use crate::{dns::{self, Outcome, Rule}, AppState};
use anyhow::Result;
use futures::{stream, StreamExt};
use serde_json::Value;
use sqlx::{FromRow, PgPool};
use std::{collections::{HashMap, BTreeMap}, net::IpAddr, sync::Arc, time::{Duration, Instant}};

const LOCK_ID: i64 = 834_526_108;
const BATCH_SIZE: i64 = 16;
const CONCURRENCY: usize = 4;
const HEALTH_TTL: Duration = Duration::from_secs(300);
const CACHE_TTL: Duration = Duration::from_secs(60);
const RECONCILE_INTERVAL: Duration = Duration::from_secs(60);
const PTR_ERROR_RETRY: Duration = Duration::from_secs(60);
const PTR_BATCH_SIZE: i64 = 16;
const BATCH_DELAY: Duration = Duration::from_secs(3);
const IDLE_POLL: Duration = Duration::from_secs(60);
type PreparedCache = HashMap<i64, (Instant, Arc<Prepared>)>;

pub async fn wake(pool: &PgPool, reason: &str) {
    if sqlx::query("SELECT pg_notify('ip_sentinel_scheduler',$1)").bind(reason).execute(pool).await.is_err() {
        tracing::warn!("Scheduler wake-up failed; timed reconciliation remains active");
    }
}

#[derive(Clone, Debug, FromRow)]
pub struct ListConfig {
    pub id: i64,
    pub provider_id: i64,
    pub endpoint: String,
    pub timeout_ms: i32,
    pub max_retries: i32,
    pub settings: Value,
}
#[derive(Clone, Debug, FromRow)]
struct Target {
    ip_id: i64,
    blocklist_id: i64,
    ip_address: String,
    next_check_at: chrono::DateTime<chrono::Utc>,
    interval_seconds: i32,
    manual_requested_at: Option<chrono::DateTime<chrono::Utc>>,
}

#[derive(Clone)]
struct Prepared {
    zone: String,
    list: ListConfig,
    rules: Vec<Rule>,
}

struct HealthCache {
    fingerprint: String,
    tested_at: Instant,
    ok: bool,
}

pub async fn get_list(pool: &PgPool, id: i64) -> Result<ListConfig> {
    Ok(sqlx::query_as::<_,ListConfig>("SELECT id,provider_id,endpoint,timeout_ms,max_retries,settings FROM blocklists WHERE id=$1")
        .bind(id).fetch_one(pool).await?)
}

async fn prepare(pool: &PgPool, list: ListConfig) -> Result<Prepared> {
    let values = sqlx::query_as::<_,(String,Value)>("SELECT key,value FROM provider_settings WHERE provider_id=$1")
        .bind(list.provider_id).fetch_all(pool).await?.into_iter().collect::<HashMap<_,_>>();
    let zone = dns::resolve_zone(&list.endpoint,&values)?;
    let rules = sqlx::query_as::<_,Rule>("SELECT id,response_type,code,name,description,result_type,severity,notify FROM response_codes WHERE blocklist_id=$1 AND enabled")
        .bind(list.id).fetch_all(pool).await?;
    Ok(Prepared { zone,list,rules })
}

async fn record_health(pool: &PgPool, list_id: i64, status: &str, message: &str) -> Result<()> {
    sqlx::query("INSERT INTO blocklist_health (blocklist_id,status,message) VALUES($1,$2,$3) ON CONFLICT(blocklist_id) DO UPDATE SET status=excluded.status,message=excluded.message,checked_at=now()")
        .bind(list_id).bind(status).bind(message).execute(pool).await?;
    Ok(())
}

/// A manual test uses the DB configuration. It does not query every monitored IP.
pub async fn test_list(state: &AppState, id: i64) -> Result<serde_json::Value> {
    let list = get_list(&state.pool,id).await?;
    let (status,message) = match prepare(&state.pool,list).await {
        Ok(p) => match dns::positive_test(&state.resolver,&p.zone,&p.list.settings,p.list.timeout_ms).await {
            Ok(Some(true)) => ("healthy","Expected positive DNSBL response received."),
            Ok(Some(false)) => ("failed","Configured control query failed."),
            Ok(None) => ("not_configured","Configure test_positive_ip and test_expected_codes first."),
            Err(_) => ("config_error","Invalid test configuration."),
        },
        Err(_) => ("config_error","Missing or invalid provider settings."),
    };
    record_health(&state.pool,id,status,message).await?;
    Ok(serde_json::json!({"status":status,"message":message}))
}

pub async fn seed_states(pool: &PgPool) -> Result<()> {
    // Spread new (IP, list) pairs over their configured interval.
    sqlx::query("INSERT INTO ip_blocklist_state(ip_id,blocklist_id,next_check_at)
      SELECT i.id,b.id,now() + (random() * b.interval_seconds) * interval '1 second'
      FROM monitored_ips i CROSS JOIN blocklists b JOIN providers p ON p.id=b.provider_id
      WHERE i.enabled AND i.archived_at IS NULL AND p.enabled AND b.enabled
        AND (b.target_type='ip' OR (b.target_type='ipv4' AND family(i.ip_address)=4) OR (b.target_type='ipv6' AND family(i.ip_address)=6))
      AND NOT EXISTS (SELECT 1 FROM ip_blocklist_state s WHERE s.ip_id=i.id AND s.blocklist_id=b.id)
      ON CONFLICT (ip_id,blocklist_id) DO NOTHING").execute(pool).await?;
    Ok(())
}

pub async fn run(state: AppState) {
    loop {
        match acquire_and_run(&state).await {
            Ok(()) => tracing::info!("Scheduler lock held by another instance; waiting"),
            Err(_) => tracing::warn!("Scheduler or database unavailable; will retry"),
        }
        tokio::time::sleep(Duration::from_secs(10)).await;
    }
}
async fn acquire_and_run(state: &AppState) -> Result<()> {
    let mut connection=state.pool.acquire().await?;
    let locked: bool=sqlx::query_scalar("SELECT pg_try_advisory_lock($1)").bind(LOCK_ID).fetch_one(&mut *connection).await?;
    if !locked { return Ok(()); }
    tracing::info!("Scheduler acquired leader lock");
    let mut listener = crate::wakeup::connect(&state.pool, "ip_sentinel_scheduler").await;
    let mut health: HashMap<i64,HealthCache> = HashMap::new();
    let mut cache = PreparedCache::new();
    let mut next_seed = Instant::now();
    // One recovery read at leader startup; idle PTR has no periodic DB poll.
    // A new import/manual request wakes it, then we drain the explicit queue.
    let mut next_ptr = Some(Instant::now());
    loop {
        if sqlx::query("SELECT 1").execute(&mut *connection).await.is_err() {
            let _=connection.close().await;
            return Err(anyhow::anyhow!("Scheduler lost leader connection"));
        }
        if Instant::now() >= next_seed {
            next_seed = Instant::now() + match seed_states(&state.pool).await {
                Ok(()) => RECONCILE_INTERVAL,
                Err(_) => { tracing::warn!("Scheduler reconciliation failed"); BATCH_DELAY }
            };
            cache.retain(|_, (at,_)| at.elapsed() < CACHE_TTL);
        }
        let ptr_due = next_ptr.is_some_and(|at| Instant::now() >= at);
        let (checks, ptr) = tokio::join!(
            tick(state,&mut health,&mut cache),
            async { if ptr_due { ptr_tick(state).await.map(Some) } else { Ok(None) } }
        );
        match ptr {
            Ok(Some(count)) => next_ptr = if count >= PTR_BATCH_SIZE as usize {
                Some(Instant::now() + BATCH_DELAY)
            } else {
                None
            },
            Ok(None) => {},
            Err(_) => { tracing::warn!("PTR enrichment iteration failed"); next_ptr = Some(Instant::now() + PTR_ERROR_RETRY); }
        }
        let delay = match checks {
            Ok(count) if count >= BATCH_SIZE as usize => BATCH_DELAY, // Drain backlog in bounded batches.
            Ok(_) => IDLE_POLL, // At most one minute of ordinary scheduling jitter while idle.
            Err(_) => { tracing::warn!("Scheduler iteration failed"); BATCH_DELAY }
        }.min(next_seed.saturating_duration_since(Instant::now()))
         .min(next_ptr.map(|at| at.saturating_duration_since(Instant::now())).unwrap_or(IDLE_POLL))
         .max(BATCH_DELAY);
        let earliest = Instant::now() + BATCH_DELAY;
        // Local wake-up is independent of LISTEN availability. NOTIFY also wakes
        // a leader in another replica; all queued intent persists in the DB.
        let reason = tokio::select! {
            _ = state.manual_wake.notified() => Some("manual".to_owned()),
            _ = state.ptr_wake.notified() => Some("ptr".to_owned()),
            reason = crate::wakeup::wait(&mut listener,delay) => reason,
        };
        if let Some(reason) = reason {
            // Manual queue changes only wake the worker. Config changes invalidate
            // prepared zones/rules and health so new settings take effect promptly.
            if reason == "ptr" {
                next_ptr = Some(Instant::now());
            } else if reason != "queue" && reason != "manual" {
                next_seed = Instant::now();
                if reason != "ips" {
                    cache.clear();
                    health.clear();
                }
            }
            if listener.is_none() {
                listener = crate::wakeup::connect(&state.pool, "ip_sentinel_scheduler").await;
                if listener.is_some() {
                    // NOTIFY is not durable; recover once after listener reconnection.
                    next_ptr = Some(Instant::now());
                    next_seed = Instant::now();
                    cache.clear();
                    health.clear();
                }
            }
            tokio::time::sleep(earliest.saturating_duration_since(Instant::now())).await;
        } else if listener.is_none() {
            listener = crate::wakeup::connect(&state.pool, "ip_sentinel_scheduler").await;
            if listener.is_some() {
                next_ptr = Some(Instant::now());
                next_seed = Instant::now();
                cache.clear();
                health.clear();
            }
        }
    }
}

// Bounded explicit PTR work. Pending intent is durable across restarts.
// Never overwrite a manually populated hostname or clear a newer request.
async fn ptr_tick(state:&AppState)->Result<usize> {
    let pending=sqlx::query_as::<_,(i64,String,chrono::DateTime<chrono::Utc>)>("SELECT id,host(ip_address),ptr_requested_at FROM monitored_ips
        WHERE enabled AND archived_at IS NULL AND hostname='' AND ptr_requested_at IS NOT NULL
        ORDER BY id LIMIT $1").bind(PTR_BATCH_SIZE).fetch_all(&state.pool).await?;
    let count=pending.len();
    let resolver=&state.resolver;
    let looked_up=stream::iter(pending.into_iter().map(|(id,ip,requested_at)| async move {
        let name=match ip.parse::<IpAddr>() {
            Ok(ip)=>dns::lookup_ptr(resolver,ip).await,
            Err(_)=>None,
        };
        (id,name,requested_at)
    })).buffer_unordered(8).collect::<Vec<_>>().await;
    for (id,name,requested_at) in looked_up {
        sqlx::query("UPDATE monitored_ips SET hostname=COALESCE($2,hostname),
            ptr_checked_at=now(),ptr_requested_at=NULL,updated_at=now()
            WHERE id=$1 AND enabled AND archived_at IS NULL AND hostname='' AND ptr_requested_at=$3")
            .bind(id).bind(name).bind(requested_at).execute(&state.pool).await?;
    }
    Ok(count)
}

async fn tick(state: &AppState, health: &mut HashMap<i64,HealthCache>, cache: &mut PreparedCache) -> Result<usize> {
    let mut targets=sqlx::query_as::<_,Target>("SELECT s.ip_id,s.blocklist_id,host(i.ip_address) AS ip_address,s.next_check_at,b.interval_seconds,s.manual_requested_at
      FROM ip_blocklist_state s JOIN monitored_ips i ON i.id=s.ip_id JOIN blocklists b ON b.id=s.blocklist_id JOIN providers p ON p.id=b.provider_id
      WHERE s.next_check_at <= now() AND i.enabled AND i.archived_at IS NULL AND b.enabled AND p.enabled
      AND (b.target_type='ip' OR (b.target_type='ipv4' AND family(i.ip_address)=4) OR (b.target_type='ipv6' AND family(i.ip_address)=6))
      ORDER BY (s.manual_requested_at IS NOT NULL) DESC,s.manual_requested_at ASC NULLS LAST,b.priority ASC,s.next_check_at ASC LIMIT $1")
      .bind(BATCH_SIZE).fetch_all(&state.pool).await?;
    let mut count=targets.len();
    if targets.first().is_some_and(|t| t.manual_requested_at.is_some()) {
        targets.retain(|t| t.manual_requested_at.is_some());
        // Do not interleave ordinary lists ahead of the manual IP in this batch.
        if targets.len()<count {count=BATCH_SIZE as usize;}
    }
    let mut groups=BTreeMap::<i64,Vec<Target>>::new();
    for t in targets { groups.entry(t.blocklist_id).or_default().push(t); }
    for (list_id,targets) in groups {
        let prepared = if let Some((_,p)) = cache.get(&list_id).filter(|(at,_)| at.elapsed()<CACHE_TTL) {
            p.clone()
        } else {
            let config=get_list(&state.pool,list_id).await?;
            match prepare(&state.pool,config).await {
                Ok(p) => {
                    let p=Arc::new(p);
                    cache.insert(list_id,(Instant::now(),p.clone()));
                    p
                },
                Err(_) => {
                    cache.remove(&list_id);
                    record_health(&state.pool,list_id,"config_error","Provider settings or DNSBL zone are invalid.").await?;
                    for t in targets {
                        persist(&state.pool,&t,Outcome::error("config_error","Provider settings or DNSBL zone are invalid."),0,1).await?;
                    }
                    continue;
                }
            }
        };
        let fingerprint=format!("{}|{}|{}",prepared.zone,prepared.list.timeout_ms,prepared.list.settings);
        let healthy=if let Some(entry) = health.get(&list_id).filter(|e| e.fingerprint==fingerprint && e.tested_at.elapsed()<HEALTH_TTL) { entry.ok } else {
            let (ok,status,message)=match dns::positive_test(&state.resolver,&prepared.zone,&prepared.list.settings,prepared.list.timeout_ms).await {
                Ok(Some(true)) => (true,"healthy","Configured control queries passed."),
                Ok(None) => (true,"not_configured","No positive test configured; negative answers are not independently verified."),
                Ok(Some(false)) => (false,"failed","Control query failed; reputation checks paused."),
                Err(_) => (false,"config_error","Invalid positive test configuration."),
            };
            record_health(&state.pool,list_id,status,message).await?;
            health.insert(list_id,HealthCache { fingerprint,tested_at:Instant::now(),ok });
            ok
        };
        if !healthy {
            for t in targets {
                persist(&state.pool,&t,Outcome::error("provider_error","Provider control check is failing; reputation was not updated."),0,1).await?;
            }
            continue;
        }
        let results=stream::iter(targets.into_iter().map(|t| {
            let prepared=prepared.clone();
            async move {
                let start=Instant::now();
                let (outcome,attempts)=check_one(&state.resolver,&t,&prepared).await;
                let millis=start.elapsed().as_millis().min(i32::MAX as u128) as i32;
                persist(&state.pool,&t,outcome,millis,attempts).await
            }
        })).buffer_unordered(CONCURRENCY).collect::<Vec<_>>().await;
        for result in results { result?; }
    }
    Ok(count)
}

async fn check_one(resolver: &str, target: &Target, p: &Prepared) -> (Outcome,i32) {
    let name=match target.ip_address.parse::<IpAddr>().ok().and_then(|ip| dns::make_qname(ip,&p.zone).ok()) {
        Some(name)=>name,
        None=>return (Outcome::error("config_error","Invalid IP or query name"),1),
    };
    let mut attempt=0;
    loop {
        attempt+=1;
        let outcome=dns::interpret(dns::lookup(resolver,&name,p.list.timeout_ms).await,&p.rules);
        if !outcome.should_retry() || attempt>p.list.max_retries { return (outcome,attempt); }
        tokio::time::sleep(Duration::from_millis(500 * (1u64 << (attempt-1)))).await;
    }
}

#[derive(FromRow)]
struct Previous {
    current_status: String,
    last_result_type: Option<String>,
    consecutive_errors: i32,
}

async fn persist(pool: &PgPool,target: &Target,outcome: Outcome,duration_ms: i32,attempts: i32) -> Result<()> {
    let mut tx=pool.begin().await?;
    // Use the current configured interval, not a potentially stale prepared
    // DNSBL configuration. Lock the list first, as in save_blocklist.
    let interval_seconds:i32=sqlx::query_scalar("SELECT interval_seconds FROM blocklists WHERE id=$1 FOR SHARE")
        .bind(target.blocklist_id).fetch_one(&mut *tx).await?;
    let previous=sqlx::query_as::<_,Previous>("SELECT current_status,last_result_type,consecutive_errors FROM ip_blocklist_state WHERE ip_id=$1 AND blocklist_id=$2 FOR UPDATE")
        .bind(target.ip_id).bind(target.blocklist_id).fetch_one(&mut *tx).await?;
    let (result_id,checked_at):(i64,chrono::DateTime<chrono::Utc>)=sqlx::query_as("INSERT INTO check_results(ip_id,blocklist_id,result_type,raw_response,duration_ms,error_message,attempts,checked_at)
        VALUES($1,$2,$3,$4,$5,$6,$7,clock_timestamp()) RETURNING id,checked_at")
        .bind(target.ip_id).bind(target.blocklist_id).bind(&outcome.result_type).bind(&outcome.raw_response)
        .bind(duration_ms).bind(&outcome.error_message).bind(attempts).fetch_one(&mut *tx).await?;
    for code in &outcome.codes {
        sqlx::query("INSERT INTO check_result_codes(check_result_id,response_code_id,response_type,code,name,description,result_type,severity,notify)
            VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)")
            .bind(result_id).bind(code.rule_id).bind(&code.response_type).bind(&code.code).bind(&code.name)
            .bind(&code.description).bind(&code.result_type).bind(&code.severity).bind(code.notify).execute(&mut *tx).await?;
    }
    let success=outcome.is_success();
    let new_status=if success { outcome.result_type.as_str() } else { previous.current_status.as_str() };
    let changed=previous.current_status!=new_status;
    let errors=if success { 0 } else { previous.consecutive_errors.saturating_add(1) };
    // Wait the full configured interval after the actual result, including
    // errors. A configuration change during this check must not leave a
    // shortened schedule based on the previous result. Preserve newer
    // single-IP requests and explicit reschedules with an unchanged interval.
    sqlx::query("UPDATE ip_blocklist_state SET current_status=$3,last_result_type=$4,last_checked_at=$13,
        last_success_at=CASE WHEN $5 THEN $13 ELSE last_success_at END,
        last_changed_at=CASE WHEN $6 THEN $13 ELSE last_changed_at END,
        next_check_at=CASE WHEN manual_requested_at IS DISTINCT FROM $11::timestamptz
            OR (next_check_at IS DISTINCT FROM $7::timestamptz AND $8::int=$12::int) THEN next_check_at
            ELSE $13::timestamptz+$8::int*interval '1 second' END,
        manual_requested_at=CASE WHEN manual_requested_at IS NOT DISTINCT FROM $11::timestamptz THEN NULL ELSE manual_requested_at END,
        consecutive_errors=$9,last_result_id=$10 WHERE ip_id=$1 AND blocklist_id=$2")
        .bind(target.ip_id).bind(target.blocklist_id).bind(new_status).bind(&outcome.result_type)
        .bind(success).bind(changed).bind(target.next_check_at.clone()).bind(interval_seconds).bind(errors).bind(result_id).bind(target.manual_requested_at.clone()).bind(target.interval_seconds).bind(checked_at).execute(&mut *tx).await?;
    let severity=if outcome.codes.iter().any(|c| c.notify&&c.severity=="critical") { "critical" }
        else if outcome.codes.iter().any(|c| c.notify&&c.severity=="warning") { "warning" } else { "info" };
    let event=if changed && (new_status=="listed" || previous.current_status=="listed") {
        Some(("status_change",severity,format!("Reputation changed: {} → {}",previous.current_status,new_status)))
    } else if !success && (previous.consecutive_errors==0 || previous.last_result_type.as_deref()!=Some(outcome.result_type.as_str())) {
        Some(("check_error","warning",outcome.error_message.clone().unwrap_or_else(||"Check failed".into())))
    } else if success && previous.consecutive_errors>0 {
        Some(("check_recovered","info","Checks recovered.".into()))
    } else { None };
    if let Some((kind,severity,message))=event {
        sqlx::query("INSERT INTO status_events(ip_id,blocklist_id,result_id,previous_status,new_status,kind,severity,message)
            VALUES($1,$2,$3,$4,$5,$6,$7,$8)")
            .bind(target.ip_id).bind(target.blocklist_id).bind(result_id).bind(&previous.current_status)
            .bind(new_status).bind(kind).bind(severity).bind(message).execute(&mut *tx).await?;
    }
    tx.commit().await?;
    Ok(())
}
