use crate::AppState;
use actix_web::{web, HttpResponse};
use anyhow::{bail, Result};
use chrono::{DateTime, NaiveDateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sqlx::{FromRow, PgPool, Postgres, Transaction};
use std::{collections::{BTreeMap, BTreeSet}, time::Duration};

const EVENT: &str = "ip_sentinel_report";
const ENDPOINT: &str = "https://esputnik.com/api/v3/event";
const MAX_BYTES: usize = 19_000; // Below documented 20 KB request body limit.
const MAX_ATTEMPTS: i32 = 3;

fn api_key() -> Option<String> {
    std::env::var("ESPUTNIK_API_KEY").ok().map(|s| s.trim().to_owned()).filter(|s| !s.is_empty())
}

#[derive(Debug, Clone, Deserialize, Serialize, FromRow)]
struct Recipient { email: String, enabled: bool }

#[derive(Debug, Deserialize)]
pub struct SettingsInput {
    enabled: bool,
    times: Vec<String>,
    recipients: Vec<Recipient>,
}

fn time_to_minute(s: &str) -> Option<i16> {
    let b = s.as_bytes();
    if b.len()!=5 || b[2]!=b':' || ![b[0],b[1],b[3],b[4]].iter().all(u8::is_ascii_digit) {
        return None;
    }
    let h=((b[0]-b'0') as i16)*10+(b[1]-b'0') as i16;
    let m=((b[3]-b'0') as i16)*10+(b[4]-b'0') as i16;
    (h<24 && m<60).then_some(h*60+m)
}
fn normalize_email(email: &str) -> Option<String> {
    let s=email.trim().to_ascii_lowercase();
    if s.len()>254 || !s.is_ascii() || s.bytes().any(|b| b.is_ascii_whitespace() || b.is_ascii_control()) {return None;}
    let (local,domain)=s.split_once('@')?;
    if local.is_empty() || local.len()>64 || local.starts_with('.') || local.ends_with('.') || local.contains("..") ||
       !local.bytes().all(|b| b.is_ascii_alphanumeric() || b".!#$%&'*+-/=?^_`{|}~".contains(&b)) ||
       // eSputnik event keys also reject these characters.
       s.bytes().any(|b| b"<>;\\/|\"`'^?!,".contains(&b)) || !domain.contains('.') ||
       !domain.split('.').all(|l| !l.is_empty() && l.len()<=63 && !l.starts_with('-') && !l.ends_with('-')
           && l.bytes().all(|b| b.is_ascii_alphanumeric() || b==b'-')) {return None;}
    Some(s)
}
fn validate(v: &SettingsInput) -> std::result::Result<(BTreeSet<i16>,BTreeMap<String,bool>), &'static str> {
    let mut times=BTreeSet::new();
    for s in &v.times {
        if !times.insert(time_to_minute(s).ok_or("Invalid time; use HH:MM")?) {return Err("Duplicate report time");}
    }
    if v.enabled && times.is_empty() {return Err("Add at least one report time or disable notifications");}
    let mut recipients=BTreeMap::new();
    for r in &v.recipients {
        let email=normalize_email(&r.email).ok_or("Invalid email address")?;
        if recipients.insert(email,r.enabled).is_some() {return Err("Duplicate email address");}
    }
    Ok((times,recipients))
}
fn db_error() -> HttpResponse {
    HttpResponse::InternalServerError().json(json!({"error":"Notification database operation failed"}))
}
async fn settings_json(pool: &PgPool) -> Result<Value> {
    let enabled:bool=sqlx::query_scalar("SELECT enabled FROM notification_settings WHERE id=1").fetch_one(pool).await?;
    let minutes:Vec<i16>=sqlx::query_scalar("SELECT minute_of_day FROM notification_schedule ORDER BY minute_of_day").fetch_all(pool).await?;
    let recipients:Vec<Recipient>=sqlx::query_as("SELECT email,enabled FROM notification_recipients ORDER BY email").fetch_all(pool).await?;
    let recent:Value=sqlx::query_scalar("SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.report_at DESC),'[]'::jsonb) FROM (
        SELECT r.local_slot,r.report_at,r.status,r.affected_ip_count,
        (SELECT count(*) FROM notification_outbox o WHERE o.local_slot=r.local_slot AND o.status='sent') AS sent,
        (SELECT count(*) FROM notification_outbox o WHERE o.local_slot=r.local_slot AND o.status IN ('failed','uncertain')) AS errors,
        (SELECT count(*) FROM notification_outbox o WHERE o.local_slot=r.local_slot AND o.status IN ('pending','sending')) AS pending
        FROM notification_runs r ORDER BY r.local_slot DESC LIMIT 8) x").fetch_one(pool).await?;
    Ok(json!({"enabled":enabled,"times":minutes.iter().map(|m|format!("{:02}:{:02}",m/60,m%60)).collect::<Vec<_>>(),
        "timezone":"Europe/Kyiv","recipients":recipients,"api_configured":api_key().is_some(),"recent":recent}))
}
pub async fn get_settings(state:web::Data<AppState>) -> HttpResponse {
    match settings_json(&state.pool).await {Ok(v)=>HttpResponse::Ok().json(v), Err(_)=>db_error()}
}
pub async fn save_settings(state:web::Data<AppState>,v:web::Json<SettingsInput>) -> HttpResponse {
    let (times,recipients)=match validate(&v) {Ok(v)=>v,Err(e)=>return HttpResponse::BadRequest().json(json!({"error":e}))};
    let result:Result<()> = async {
        let mut tx=state.pool.begin().await?;
        sqlx::query("UPDATE notification_settings SET enabled=$1,updated_at=now() WHERE id=1").bind(v.enabled).execute(&mut *tx).await?;
        sqlx::query("DELETE FROM notification_schedule").execute(&mut *tx).await?;
        for m in times {sqlx::query("INSERT INTO notification_schedule(minute_of_day) VALUES($1)").bind(m).execute(&mut *tx).await?;}
        let emails:Vec<String>=recipients.keys().cloned().collect();
        sqlx::query("DELETE FROM notification_recipients WHERE NOT(email=ANY($1::text[]))").bind(&emails).execute(&mut *tx).await?;
        for (email,enabled) in recipients {
            sqlx::query("INSERT INTO notification_recipients(email,enabled) VALUES($1,$2) ON CONFLICT(email) DO UPDATE SET enabled=excluded.enabled").bind(email).bind(enabled).execute(&mut *tx).await?;
        }
        sqlx::query("UPDATE notification_outbox o SET status='cancelled',last_error='Disabled or removed' WHERE status='pending'
            AND (NOT $1 OR NOT EXISTS(SELECT 1 FROM notification_recipients r WHERE r.email=o.recipient_email AND r.enabled))")
            .bind(v.enabled).execute(&mut *tx).await?;
        tx.commit().await?;
        Ok(())
    }.await;
    if result.is_err() {return db_error();}
    get_settings(state).await
}

#[derive(Debug, Clone, FromRow)]
struct Listed {
    provider_id: i64, provider_name: String, ip_address: String, hostname: String,
    list_name: String, delisting_url: String, last_confirmed_at: DateTime<Utc>, reasons: Value,
}
async fn listings(tx: &mut Transaction<'_,Postgres>) -> Result<Vec<Listed>> {
    // Use LAST CONFIRMED listing's codes, not last_result_id (which can be a failed attempt).
    Ok(sqlx::query_as("SELECT p.id AS provider_id,p.name AS provider_name,host(i.ip_address) AS ip_address,
        i.hostname,b.name AS list_name,b.delisting_url,s.last_success_at AS last_confirmed_at,
        COALESCE((SELECT jsonb_agg(jsonb_build_object('code',c.code,
           'description',CASE WHEN c.description='' THEN c.name ELSE c.description END) ORDER BY c.code)
           FROM check_result_codes c WHERE c.check_result_id=confirmed.id AND c.result_type='listed'),'[]'::jsonb) AS reasons
        FROM ip_blocklist_state s JOIN monitored_ips i ON i.id=s.ip_id
        JOIN blocklists b ON b.id=s.blocklist_id JOIN providers p ON p.id=b.provider_id
        LEFT JOIN LATERAL (SELECT cr.id FROM check_results cr WHERE cr.ip_id=s.ip_id AND cr.blocklist_id=s.blocklist_id
            AND cr.result_type='listed' AND cr.checked_at<=s.last_success_at ORDER BY cr.checked_at DESC,cr.id DESC LIMIT 1) confirmed ON true
        WHERE s.current_status='listed' AND s.last_success_at IS NOT NULL
        AND i.enabled AND i.archived_at IS NULL AND p.enabled AND b.enabled
        AND (b.target_type='ip' OR (b.target_type='ipv4' AND family(i.ip_address)=4) OR (b.target_type='ipv6' AND family(i.ip_address)=6))
        ORDER BY p.name,p.id,i.ip_address,b.name,b.id").fetch_all(&mut **tx).await?)
}
fn safe_delist(template:&str, ip:&str) -> Option<String> {
    if template.is_empty() {return None;}
    let raw=template.replace("{ip}",&ip.replace(':',"%3A"));
    if raw.contains('{') || raw.contains('}') {return None;}
    let u=reqwest::Url::parse(&raw).ok()?;
    if !matches!(u.scheme(),"http"|"https") || u.host_str().is_none() || !u.username().is_empty() || u.password().is_some() {return None;}
    if u.as_str().to_ascii_lowercase().contains("%7b") || u.as_str().to_ascii_lowercase().contains("%7d") {return None;}
    Some(u.to_string())
}
fn grouped(rows:&[Listed])->Vec<Value> {
    let mut groups:BTreeMap<i64,(String,Vec<Value>)>=BTreeMap::new();
    for r in rows {
        let mut item=json!({"ip_address":r.ip_address,"hostname":r.hostname,"list_name":r.list_name,
            "last_confirmed_at":r.last_confirmed_at.to_rfc3339(),"reasons":r.reasons});
        if let Some(url)=safe_delist(&r.delisting_url,&r.ip_address) {item["delisting_url"]=json!(url);}
        groups.entry(r.provider_id).or_insert_with(||(r.provider_name.clone(),vec![])).1.push(item);
    }
    groups.into_values().map(|(name,listings)|json!({"provider_name":name,"listings":listings})).collect()
}
fn body(email:&str,at:&DateTime<Utc>,rows:&[Listed],ip_count:usize,provider_count:usize,parts:Option<(usize,usize)>)->Value {
    let mut params=json!({"email":email,"report_at":at.to_rfc3339(),"affected_ip_count":ip_count,
        "provider_count":provider_count,"providers":grouped(rows)});
    if let Some((part,total))=parts {params["part"]=json!(part);params["parts"]=json!(total);}
    json!({"eventTypeKey":EVENT,"keyValue":email,"params":params})
}
fn make_payloads(email:&str,at:&DateTime<Utc>,rows:&[Listed])->Result<Vec<Value>> {
    if rows.is_empty() {return Ok(vec![]);}
    let ips=rows.iter().map(|r| &r.ip_address).collect::<BTreeSet<_>>().len();
    let providers=rows.iter().map(|r| r.provider_id).collect::<BTreeSet<_>>().len();
    let whole=body(email,at,rows,ips,providers,None);
    if serde_json::to_vec(&whole)?.len()<=MAX_BYTES {return Ok(vec![whole]);}
    let mut ranges=vec![];
    let mut start=0;
    // Reserve maximum possible part numbering in sizing, then give actual part numbers.
    let upper=rows.len();
    for end in 1..=rows.len() {
        let b=body(email,at,&rows[start..end],ips,providers,Some((upper,upper)));
        if serde_json::to_vec(&b)?.len()>MAX_BYTES {
            if end-1==start {bail!("Single listing exceeds report body limit");}
            ranges.push((start,end-1));
            start=end-1;
            let single=body(email,at,&rows[start..end],ips,providers,Some((upper,upper)));
            if serde_json::to_vec(&single)?.len()>MAX_BYTES {bail!("Single listing exceeds report body limit");}
        }
    }
    ranges.push((start,rows.len()));
    let total=ranges.len();
    Ok(ranges.into_iter().enumerate().map(|(i,(s,e))|body(email,at,&rows[s..e],ips,providers,Some((i+1,total)))).collect())
}

async fn queue_slot(pool:&PgPool,key_configured:bool)->Result<()> {
    let mut tx=pool.begin().await?;
    // Serialize config edits and slot creation. No HTTP while a transaction is open.
    let enabled:bool=sqlx::query_scalar("SELECT enabled FROM notification_settings WHERE id=1 FOR UPDATE").fetch_one(&mut *tx).await?;
    if !enabled {tx.commit().await?;return Ok(());}
    // Poll during the selected Kyiv minute. No catch-up for intentional downtime.
    let slot:Option<NaiveDateTime>=sqlx::query_scalar("SELECT x.slot FROM
        (SELECT date_trunc('minute',clock_timestamp() AT TIME ZONE 'Europe/Kyiv') AS slot) x
        JOIN notification_schedule s ON s.minute_of_day=extract(hour FROM x.slot)::int*60+extract(minute FROM x.slot)::int
        WHERE NOT EXISTS(SELECT 1 FROM notification_runs r WHERE r.local_slot=x.slot)")
        .fetch_optional(&mut *tx).await?;
    let Some(slot)=slot else {tx.commit().await?;return Ok(());};
    let recipients:Vec<String>=sqlx::query_scalar("SELECT email FROM notification_recipients WHERE enabled ORDER BY email").fetch_all(&mut *tx).await?;
    let rows=if !recipients.is_empty() {listings(&mut tx).await?} else {vec![]};
    let status=if recipients.is_empty() {"no_recipients"} else if rows.is_empty() {"empty"} else if !key_configured {"no_key"} else {"queued"};
    let count=rows.iter().map(|r|&r.ip_address).collect::<BTreeSet<_>>().len() as i32;
    let at:DateTime<Utc>=sqlx::query_scalar("INSERT INTO notification_runs(local_slot,status,affected_ip_count)
        VALUES($1,$2,$3) RETURNING report_at").bind(slot).bind(status).bind(count).fetch_one(&mut *tx).await?;
    if status=="queued" {
        for email in recipients {
            match make_payloads(&email,&at,&rows) {
                Ok(parts)=>for (i,p) in parts.into_iter().enumerate() {
                    sqlx::query("INSERT INTO notification_outbox(local_slot,recipient_email,part,payload) VALUES($1,$2,$3,$4)")
                        .bind(slot).bind(&email).bind((i+1) as i32).bind(p).execute(&mut *tx).await?;
                },
                Err(_)=>{sqlx::query("INSERT INTO notification_outbox(local_slot,recipient_email,part,payload,status,last_error)
                    VALUES($1,$2,1,'{}','failed','Single listing exceeds event size limit')").bind(slot).bind(&email).execute(&mut *tx).await?;}
            }
        }
    }
    tx.commit().await?;
    Ok(())
}
#[derive(FromRow)]
struct Job {id:i64,payload:Value,attempts:i32}
async fn claim(pool:&PgPool)->Result<Option<Job>> {
    // Do not automatically repeat a request that may have reached eSputnik before a crash.
    sqlx::query("UPDATE notification_outbox SET status='uncertain',last_error='Interrupted send; delivery unknown'
        WHERE status='sending' AND claimed_at < now()-interval '2 minutes'").execute(pool).await?;
    sqlx::query("UPDATE notification_outbox o SET status='cancelled',last_error='Expired, disabled or removed' WHERE status='pending' AND
        (expires_at<=now() OR NOT EXISTS(SELECT 1 FROM notification_settings s WHERE s.id=1 AND s.enabled)
        OR NOT EXISTS(SELECT 1 FROM notification_recipients r WHERE r.email=o.recipient_email AND r.enabled))").execute(pool).await?;
    Ok(sqlx::query_as("WITH next AS (
        SELECT o.id FROM notification_outbox o JOIN notification_recipients r ON r.email=o.recipient_email AND r.enabled
        WHERE o.status='pending' AND o.next_attempt_at<=now() AND o.expires_at>now()
        AND EXISTS(SELECT 1 FROM notification_settings s WHERE s.id=1 AND s.enabled)
        ORDER BY o.next_attempt_at,o.id LIMIT 1 FOR UPDATE OF o SKIP LOCKED
        ) UPDATE notification_outbox o SET status='sending',claimed_at=now(),attempts=attempts+1
        FROM next WHERE o.id=next.id RETURNING o.id,o.payload,o.attempts").fetch_optional(pool).await?)
}
async fn deliver(pool:&PgPool,client:&reqwest::Client,key:&str,job:Job)->Result<()> {
    let response=client.post(ENDPOINT).basic_auth("ip-sentinel",Some(key)).json(&job.payload).send().await;
    let (status,err,delay):(&str,Option<String>,i32)=match response {
        Ok(r) if r.status().as_u16()==200=>("sent",None,0),
        Ok(r) if r.status().as_u16()==429=>{
            let delay=r.headers().get("retry-after").and_then(|v|v.to_str().ok()).and_then(|v|v.parse::<i32>().ok()).unwrap_or(60).clamp(60,3600);
            (if job.attempts<MAX_ATTEMPTS {"pending"} else {"failed"},Some("HTTP 429".into()),delay)
        },
        Ok(r) if r.status().is_server_error()=>("uncertain",Some("Remote server error; acceptance unknown".into()),0),
        Ok(r)=>("failed",Some(format!("API rejected request: HTTP {}",r.status().as_u16())),0),
        Err(e) if e.is_connect()=> (if job.attempts<MAX_ATTEMPTS {"pending"} else {"failed"},Some("Connection failed".into()),60),
        Err(_)=>("uncertain",Some("Request interrupted; acceptance unknown".into()),0),
    };
    sqlx::query("UPDATE notification_outbox SET status=$2,last_error=$3,next_attempt_at=now()+$4::int*interval '1 second',
        sent_at=CASE WHEN $2='sent' THEN now() ELSE sent_at END WHERE id=$1 AND status='sending'")
        .bind(job.id).bind(status).bind(err).bind(delay).execute(pool).await?;
    Ok(())
}
// Determine the next due calendar minute or durable outbox operation in PG.
// Use a 30s fallback to tolerate missed NOTIFY, clock changes and DST transitions.
// No SQL transaction, UPDATE or claim runs while there is no work due.
async fn next_work(pool: &PgPool, has_key: bool) -> Result<Duration> {
    let seconds: f64 = sqlx::query_scalar("WITH t AS (
        SELECT clock_timestamp() AS utc_now, clock_timestamp() AT TIME ZONE 'Europe/Kyiv' AS local_now
    ), slots AS (
        SELECT date_trunc('day',t.local_now)+d.day_offset*interval '1 day'+s.minute_of_day*interval '1 minute' AS slot,t.local_now
        FROM t CROSS JOIN generate_series(0,1) d(day_offset)
        CROSS JOIN notification_schedule s JOIN notification_settings n ON n.id=1 AND n.enabled
    )
    SELECT LEAST(30::float8,
        COALESCE((SELECT min(EXTRACT(epoch FROM (slot-local_now)))::float8 FROM slots
            WHERE slot>=date_trunc('minute',local_now)
              AND NOT EXISTS (SELECT 1 FROM notification_runs r WHERE r.local_slot=slots.slot)),30::float8),
        COALESCE((SELECT min(EXTRACT(epoch FROM (
            CASE WHEN o.status='pending' THEN LEAST(o.next_attempt_at,o.expires_at)
                 ELSE o.claimed_at+interval '2 minutes' END - t.utc_now)))::float8
            FROM notification_outbox o CROSS JOIN t
            WHERE $1 AND o.status IN ('pending','sending')),30::float8))")
        .bind(has_key).fetch_one(pool).await?;
    Ok(Duration::from_secs_f64(seconds.clamp(0.0,30.0)))
}

pub async fn run(state:AppState) {
    let client=match reqwest::Client::builder().timeout(Duration::from_secs(15)).redirect(reqwest::redirect::Policy::none()).build() {
        Ok(c)=>c,Err(_)=>{tracing::error!("Notification HTTP client unavailable");return;}
    };
    let mut listener = crate::wakeup::connect(&state.pool, "ip_sentinel_notifications").await;
    loop {
        let key=api_key();
        let delay=match next_work(&state.pool,key.is_some()).await {
            Ok(delay)=>delay,
            Err(_)=>{tracing::warn!("Notification scheduling query failed");Duration::from_secs(30)}
        };
        if !delay.is_zero() {
            crate::wakeup::wait(&mut listener,delay).await;
            if listener.is_none() {
                listener=crate::wakeup::connect(&state.pool,"ip_sentinel_notifications").await;
            }
            continue;
        }
        if queue_slot(&state.pool,key.is_some()).await.is_err() {
            tracing::warn!("Notification report scheduling failed");
            tokio::time::sleep(Duration::from_secs(5)).await;
            continue;
        }
        if let Some(key)=key {
            match claim(&state.pool).await {
                Ok(Some(job))=>{
                    if deliver(&state.pool,&client,&key,job).await.is_err() {tracing::warn!("Notification result could not be persisted");}
                    continue;
                },
                Ok(None)=>{},
                Err(_)=>tracing::warn!("Notification outbox unavailable")
            }
        }
        // Avoid a hot loop if another instance or a concurrent edit won the slot.
        tokio::time::sleep(Duration::from_secs(1)).await;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn row(i:usize)->Listed {Listed {provider_id:1,provider_name:"Abusix".into(),ip_address:format!("192.0.2.{}",i%250+1),
        hostname:"smtp.example.test".into(),list_name:"Combined".into(),delisting_url:"https://lookup.abusix.com/search?q={ip}".into(),
        last_confirmed_at:Utc::now(),reasons:json!([{"code":"127.0.0.2","description":"a".repeat(300)}])}}
    #[test] fn validation() {
        assert_eq!(time_to_minute("09:00"),Some(540));assert_eq!(time_to_minute("17:00"),Some(1020));
        for s in ["24:00","00:60","9:00","é0:0","09-00"] {assert_eq!(time_to_minute(s),None);}
        assert_eq!(normalize_email(" Admin@Example.com "),Some("admin@example.com".into()));
        assert!(normalize_email("abc@@example.com").is_none());
        assert!(validate(&SettingsInput{enabled:true,times:vec!["09:00".into(),"09:00".into()],recipients:vec![]}).is_err());
    }
    #[test] fn payload_contract_and_partition() {
        let rows=(0..200).map(row).collect::<Vec<_>>();
        let parts=make_payloads("admin@example.com",&Utc::now(),&rows).unwrap();
        assert!(parts.len()>1);
        let total:usize=parts.iter().map(|p| p["params"]["providers"].as_array().unwrap().iter().map(|g|g["listings"].as_array().unwrap().len()).sum::<usize>()).sum();
        assert_eq!(total,rows.len());
        for part in parts {
            assert!(serde_json::to_vec(&part).unwrap().len()<=MAX_BYTES);
            assert_eq!(part["eventTypeKey"],EVENT);
            assert_eq!(part["keyValue"],"admin@example.com");
            assert_eq!(part["params"]["email"],"admin@example.com");
            assert!(part["params"].get("listing_count").is_none());
        }
        assert!(make_payloads("admin@example.com",&Utc::now(),&[]).unwrap().is_empty());
    }
    #[test] fn url_validation() {
        assert!(safe_delist("javascript:alert(1)","192.0.2.1").is_none());
        assert!(safe_delist("https://example.org/{dqs_key}","192.0.2.1").is_none());
        assert!(safe_delist("https://example.org/?q={ip}","2001:db8::1").unwrap().contains("2001%3Adb8%3A%3A1"));
    }
}
