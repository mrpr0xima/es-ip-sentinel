use crate::{dns, worker, AppState};
#[path = "read_api.rs"]
mod read_api;
use actix_web::{web, HttpResponse, ResponseError};
use serde::Deserialize;
use serde_json::{json, Value};
use sqlx::PgPool;
use std::{fmt, net::IpAddr};

#[derive(Debug)]
pub struct ApiError { status: actix_web::http::StatusCode, message: String }
impl ApiError {
    fn bad(message: impl Into<String>) -> Self { Self { status: actix_web::http::StatusCode::BAD_REQUEST, message:message.into() } }
    fn not_found() -> Self { Self { status:actix_web::http::StatusCode::NOT_FOUND, message:"Record not found".into() } }
    fn internal() -> Self { Self { status:actix_web::http::StatusCode::INTERNAL_SERVER_ERROR, message:"Database or server error".into() } }
}
impl fmt::Display for ApiError { fn fmt(&self,f:&mut fmt::Formatter<'_>)->fmt::Result { write!(f,"{}",self.message) } }
impl ResponseError for ApiError {
    fn status_code(&self)->actix_web::http::StatusCode { self.status }
    fn error_response(&self)->HttpResponse { HttpResponse::build(self.status).json(json!({"error":self.message})) }
}
impl From<sqlx::Error> for ApiError {
    fn from(e:sqlx::Error)->Self {
        match e {
            sqlx::Error::RowNotFound=>Self::not_found(),
            sqlx::Error::Database(ref db) if db.is_unique_violation()=>Self { status:actix_web::http::StatusCode::CONFLICT,message:"Duplicate record".into() },
            sqlx::Error::Database(ref db) if db.is_foreign_key_violation()||db.is_check_violation()=>Self::bad("Invalid value or referenced record"),
            _=>{tracing::warn!("API database operation failed"); Self::internal()}
        }
    }
}

type ApiResult = Result<HttpResponse,ApiError>;
fn result_id(id:i64)->ApiResult { Ok(HttpResponse::Ok().json(json!({"id":id}))) }
fn text(value:&str,field:&str,max:usize,required:bool)->Result<(),ApiError> {
    if value.len()>max || (required&&value.trim().is_empty()) || value.contains('\0') { return Err(ApiError::bad(format!("Invalid {field}"))); }
    Ok(())
}
fn data_of(v:Value)->ApiResult { Ok(HttpResponse::Ok().json(v)) }
fn object()->Value { json!({}) }
fn hour()->i32 {3600}
fn timeout()->i32 {5000}
fn retries()->i32 {1}
fn priority()->i32 {100}
fn ip_target()->String {"ip".into()}
fn true_value()->bool {true}

// No custom header is required. Reject cross-origin browser writes; trusted
// CLI requests without browser Origin metadata remain supported. This is not authentication.
fn write_route() -> actix_web::Route {
    web::post().guard(actix_web::guard::fn_guard(|ctx| {
        let h=&ctx.head().headers;
        if h.get("sec-fetch-site").and_then(|v|v.to_str().ok()).is_some_and(|v|v=="cross-site"||v=="same-site") {
            return false;
        }
        if let Some(origin)=h.get("origin") {
            let Some(host)=h.get("host").and_then(|v|v.to_str().ok()) else {return false;};
            return origin.to_str().ok().is_some_and(|v| v==format!("http://{host}")||v==format!("https://{host}"));
        }
        true
    }))
}

pub fn configure(cfg:&mut web::ServiceConfig) {
    cfg.route("/health",web::get().to(health))
        .route("/snapshot",web::get().to(snapshot))
        .route("/history",web::get().to(history))
        .route("/events",web::get().to(events))
        .route("/catalog",web::get().to(read_api::catalog))
        .route("/dashboard",web::get().to(read_api::dashboard))
        .route("/blocklist-health",web::get().to(read_api::blocklist_health))
        .route("/events/unread-count",web::get().to(read_api::unread))
        .route("/ips/{id}/details",web::get().to(read_api::ip_details))
        .route("/ips/{id}/progress",web::get().to(read_api::manual_progress))
        // Share each resource between GET and POST, avoiding route shadowing.
        .service(web::resource("/providers").route(web::get().to(read_api::providers)).route(write_route().to(save_provider)))
        .service(web::resource("/provider-settings").route(web::get().to(read_api::settings)).route(write_route().to(save_setting)))
        .service(web::resource("/response-codes").route(web::get().to(read_api::codes)).route(write_route().to(save_code)))
        .service(web::resource("/ips").route(web::get().to(read_api::ips)).route(write_route().to(save_ip)))
        .service(web::resource("/notifications").route(web::get().to(crate::notifications::get_settings)).route(write_route().to(crate::notifications::save_settings)))
        .route("/blocklists",write_route().to(save_blocklist))
        .route("/ips/bulk",write_route().to(bulk_ips))
        .route("/ips/{id}/check",write_route().to(check_ip_now))
        .route("/ips/{id}/ptr",write_route().to(queue_ptr))
        .route("/providers/{id}/enabled",write_route().to(set_provider_enabled))
        .route("/blocklists/{id}/enabled",write_route().to(set_blocklist_enabled))
        .route("/providers/{id}/check",write_route().to(check_provider_now))
        .route("/blocklists/{id}/check",write_route().to(check_blocklist_now))
        .route("/events/ack-all",write_route().to(ack_all_events))
        .route("/blocklists/{id}/test",write_route().to(test_blocklist))
        .route("/events/{id}/ack",write_route().to(ack_event));
}
async fn health(state:web::Data<AppState>)->ApiResult {
    sqlx::query("SELECT 1").execute(&state.pool).await?;
    data_of(json!({"status":"ok"}))
}

async fn list_json(pool:&PgPool,query:&str)->Result<Value,ApiError> {
    Ok(sqlx::query_scalar::<_,Value>(query).fetch_one(pool).await?)
}
async fn snapshot(state:web::Data<AppState>)->ApiResult {
    let p=&state.pool;
    let providers=list_json(p,"SELECT COALESCE(jsonb_agg(to_jsonb(p) ORDER BY p.name),'[]'::jsonb) FROM providers p").await?;
    let blocklists=list_json(p,"SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.provider_name,x.name),'[]'::jsonb) FROM
        (SELECT b.*,p.name AS provider_name,h.status AS health_status,h.checked_at AS health_checked_at,h.message AS health_message
        FROM blocklists b JOIN providers p ON p.id=b.provider_id LEFT JOIN blocklist_health h ON h.blocklist_id=b.id) x").await?;
    let settings=list_json(p,"SELECT COALESCE(jsonb_agg(jsonb_build_object('id',id,'provider_id',provider_id,'key',key,'secret',secret,
        'value',CASE WHEN secret THEN NULL ELSE value END,'updated_at',updated_at) ORDER BY provider_id,key),'[]'::jsonb) FROM provider_settings").await?;
    let codes=list_json(p,"SELECT COALESCE(jsonb_agg(to_jsonb(c) ORDER BY c.blocklist_id,c.response_type,c.code),'[]'::jsonb) FROM response_codes c").await?;
    let ips=list_json(p,"SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.archived_at NULLS FIRST,x.ip_address),'[]'::jsonb) FROM
        (SELECT id,host(ip_address) AS ip_address,hostname,description,enabled,created_at,updated_at,archived_at,ptr_checked_at,ptr_requested_at FROM monitored_ips) x").await?;
    let states=list_json(p,"SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.ip_id,x.blocklist_id),'[]'::jsonb) FROM
        (SELECT s.*,r.error_message,
        (i.enabled AND i.archived_at IS NULL AND p.enabled AND b.enabled
        AND (b.target_type='ip' OR (b.target_type='ipv4' AND family(i.ip_address)=4) OR (b.target_type='ipv6' AND family(i.ip_address)=6))) AS monitoring_active,
        COALESCE((SELECT jsonb_agg(jsonb_build_object('code',c.code,'name',c.name,'description',c.description,'severity',c.severity,'result_type',c.result_type) ORDER BY c.code)
        FROM check_result_codes c WHERE c.check_result_id=r.id),'[]'::jsonb) AS codes,
        COALESCE((SELECT jsonb_agg(jsonb_build_object('code',c.code,'name',c.name,'description',c.description,'severity',c.severity,'result_type',c.result_type) ORDER BY c.code)
        FROM check_result_codes c WHERE c.check_result_id=confirmed.id),'[]'::jsonb) AS listing_codes
        FROM ip_blocklist_state s JOIN blocklists b ON b.id=s.blocklist_id JOIN providers p ON p.id=b.provider_id
        LEFT JOIN check_results r ON r.id=s.last_result_id JOIN monitored_ips i ON i.id=s.ip_id
        LEFT JOIN LATERAL (SELECT cr.id FROM check_results cr
            WHERE s.current_status='listed' AND cr.ip_id=s.ip_id AND cr.blocklist_id=s.blocklist_id
            AND cr.result_type='listed' AND cr.checked_at<=s.last_success_at
            ORDER BY cr.checked_at DESC,cr.id DESC LIMIT 1) confirmed ON true) x").await?;
    let stats=list_json(p,"SELECT jsonb_build_object(
        'checks_today',(SELECT count(*) FROM check_results WHERE checked_at>=now()-interval '24 hours'),
        'unread_events',(SELECT count(*) FROM status_events WHERE acknowledged_at IS NULL),
        'recent',(SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.hour),'[]'::jsonb) FROM
        (SELECT date_trunc('hour',checked_at) AS hour,count(*) AS total,
        count(*) FILTER(WHERE result_type='listed') AS listed,
        count(*) FILTER(WHERE result_type NOT IN('listed','not_listed')) AS errors
        FROM check_results WHERE checked_at>=now()-interval '24 hours' GROUP BY 1) x)
        )").await?;
    data_of(json!({"providers":providers,"blocklists":blocklists,"settings":settings,"codes":codes,"ips":ips,"states":states,"stats":stats}))
}

#[derive(Deserialize)]
struct Filters { ip_id:Option<i64>,ip_query:Option<String>,blocklist_id:Option<i64>,limit:Option<i64>,before_id:Option<i64> }
async fn history(state:web::Data<AppState>,q:web::Query<Filters>)->ApiResult {
    let rows=sqlx::query_scalar::<_,Value>("SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.id DESC),'[]'::jsonb) FROM
      (SELECT r.*,host(i.ip_address) AS ip_address,b.name AS blocklist_name,p.name AS provider_name,
      COALESCE((SELECT jsonb_agg(to_jsonb(c) ORDER BY c.code) FROM check_result_codes c WHERE c.check_result_id=r.id),'[]'::jsonb) AS codes
      FROM check_results r JOIN monitored_ips i ON i.id=r.ip_id JOIN blocklists b ON b.id=r.blocklist_id JOIN providers p ON p.id=b.provider_id
      WHERE ($1::bigint IS NULL OR r.ip_id=$1) AND ($2::bigint IS NULL OR r.blocklist_id=$2) AND ($3::bigint IS NULL OR r.id<$3)
      AND ($5::text IS NULL OR position(lower($5) in lower(host(i.ip_address)))>0)
      ORDER BY r.id DESC LIMIT $4) x")
      .bind(q.ip_id).bind(q.blocklist_id).bind(q.before_id).bind(q.limit.unwrap_or(100).clamp(1,500)).bind(q.ip_query.as_deref()).fetch_one(&state.pool).await?;
    data_of(rows)
}
async fn events(state:web::Data<AppState>,q:web::Query<Filters>)->ApiResult {
    let rows=sqlx::query_scalar::<_,Value>("SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.id DESC),'[]'::jsonb) FROM
      (SELECT e.*,host(i.ip_address) AS ip_address,b.name AS blocklist_name,p.name AS provider_name FROM status_events e
      JOIN monitored_ips i ON i.id=e.ip_id JOIN blocklists b ON b.id=e.blocklist_id JOIN providers p ON p.id=b.provider_id
      WHERE ($1::bigint IS NULL OR e.ip_id=$1) AND ($2::bigint IS NULL OR e.blocklist_id=$2) AND ($3::bigint IS NULL OR e.id<$3)
      AND ($5::text IS NULL OR position(lower($5) in lower(host(i.ip_address)))>0)
      ORDER BY e.id DESC LIMIT $4) x")
      .bind(q.ip_id).bind(q.blocklist_id).bind(q.before_id).bind(q.limit.unwrap_or(100).clamp(1,500)).bind(q.ip_query.as_deref()).fetch_one(&state.pool).await?;
    data_of(rows)
}

#[derive(Deserialize)]
struct ProviderInput {
    id:Option<i64>,name:String,slug:String,
    #[serde(default)] description:String,
    #[serde(default)] website_url:String,
    #[serde(default)] documentation_url:String,
    #[serde(default)] terms_url:String,
    #[serde(default)] enabled:bool,
}
async fn save_provider(state:web::Data<AppState>,v:web::Json<ProviderInput>)->ApiResult {
    text(&v.name,"name",160,true)?;text(&v.slug,"slug",80,true)?;text(&v.description,"description",4000,false)?;
    for u in [&v.website_url,&v.documentation_url,&v.terms_url] {text(u,"URL",2048,false)?;if !u.is_empty()&&!u.starts_with("https://")&&!u.starts_with("http://"){return Err(ApiError::bad("URLs must start with https:// or http://"));}}
    let id=if let Some(id)=v.id {
        sqlx::query_scalar("UPDATE providers SET name=$1,slug=$2,description=$3,website_url=$4,documentation_url=$5,terms_url=$6,enabled=COALESCE($7,enabled),updated_at=now() WHERE id=$8 RETURNING id")
          .bind(&v.name).bind(&v.slug).bind(&v.description).bind(&v.website_url).bind(&v.documentation_url).bind(&v.terms_url).bind(v.enabled).bind(id).fetch_one(&state.pool).await?
    } else {
        sqlx::query_scalar("INSERT INTO providers(name,slug,description,website_url,documentation_url,terms_url,enabled) VALUES($1,$2,$3,$4,$5,$6,COALESCE($7,false)) RETURNING id")
          .bind(&v.name).bind(&v.slug).bind(&v.description).bind(&v.website_url).bind(&v.documentation_url).bind(&v.terms_url).bind(v.enabled).fetch_one(&state.pool).await?
    };
    result_id(id)
}
#[derive(Deserialize)]
struct BlocklistInput {
    id:Option<i64>,provider_id:i64,name:String,endpoint:String,
    #[serde(default="ip_target")] target_type:String,
    #[serde(default)] description:String,
    #[serde(default)] delisting_url:Option<String>,
    #[serde(default)] enabled:Option<bool>,
    #[serde(default="hour")] interval_seconds:i32,
    #[serde(default="timeout")] timeout_ms:i32,
    #[serde(default="retries")] max_retries:i32,
    #[serde(default="priority")] priority:i32,
    #[serde(default="object")] settings:Value,
}
async fn save_blocklist(state:web::Data<AppState>,v:web::Json<BlocklistInput>)->ApiResult {
    text(&v.name,"name",160,true)?;text(&v.description,"description",4000,false)?;
    text(&v.endpoint,"endpoint",253,true)?;
    dns::validate_endpoint(&v.endpoint).map_err(|_|ApiError::bad("Invalid DNSBL zone or placeholder"))?;
    if let Some(url)=&v.delisting_url {
        text(url,"delisting URL",2048,false)?;
        let sample=url.replace("{ip}","192.0.2.1");
        if !url.is_empty() && (!sample.starts_with("https://") && !sample.starts_with("http://")
            || sample.contains('{') || sample.contains('}') || sample.chars().any(char::is_whitespace)) {
            return Err(ApiError::bad("Delisting URL must be http(s) and may contain {ip}"));
        }
    }
    if let Some(ip)=v.settings.get("test_negative_ip") {
        if ip.as_str().and_then(|i|i.parse::<IpAddr>().ok()).is_none()
            || v.settings.get("test_positive_ip").is_none() {
            return Err(ApiError::bad("Negative control requires a valid IP and a positive control"));
        }
    }
    if !v.settings.is_object(){return Err(ApiError::bad("Settings must be a JSON object"));}
    if let Some(ip)=v.settings.get("test_positive_ip") {
        if ip.as_str().and_then(|i|i.parse::<IpAddr>().ok()).is_none() {return Err(ApiError::bad("Invalid positive test IP"));}
        let valid=v.settings.get("test_expected_codes").and_then(Value::as_array).map(|a|!a.is_empty()&&a.iter().all(|x|x.as_str().and_then(|i|i.parse::<std::net::Ipv4Addr>().ok()).is_some())).unwrap_or(false);
        if !valid{return Err(ApiError::bad("Expected test codes must be a nonempty array of IPv4 addresses"));}
    }
    // Keep the interval update and its schedule adjustment atomic.
    let mut tx=state.pool.begin().await?;
    let id=if let Some(id)=v.id {
        // Lock the list before touching its per-IP state (same order as persist).
        let old_interval:i32=sqlx::query_scalar("SELECT interval_seconds FROM blocklists WHERE id=$1 AND provider_id=$2 FOR NO KEY UPDATE")
            .bind(id).bind(v.provider_id).fetch_one(&mut *tx).await?;
        // Keep the historical list identity attached to the original provider.
        let id:i64=sqlx::query_scalar("UPDATE blocklists SET name=$1,endpoint=$2,target_type=$3,description=$4,enabled=COALESCE($5,enabled),interval_seconds=$6,timeout_ms=$7,max_retries=$8,priority=$9,settings=$10,delisting_url=COALESCE($11,delisting_url),updated_at=now() WHERE id=$12 AND provider_id=$13 RETURNING id")
          .bind(&v.name).bind(&v.endpoint).bind(&v.target_type).bind(&v.description).bind(v.enabled).bind(v.interval_seconds)
          .bind(v.timeout_ms).bind(v.max_retries).bind(v.priority).bind(&v.settings).bind(v.delisting_url.as_deref()).bind(id).bind(v.provider_id).fetch_one(&mut *tx).await?;
        if old_interval != v.interval_seconds {
            // Checked pairs follow the new interval from their last actual result.
            // Never postpone an explicit single-IP request. Keep the first check
            // spread out for new pairs; only bring it forward when necessary.
            sqlx::query("UPDATE ip_blocklist_state SET next_check_at=CASE
                WHEN last_checked_at IS NULL AND next_check_at>now()+$2::int*interval '1 second'
                    THEN now()+(random()*$2::int)*interval '1 second'
                WHEN last_checked_at IS NULL THEN next_check_at
                ELSE last_checked_at+$2::int*interval '1 second' END
                WHERE blocklist_id=$1 AND manual_requested_at IS NULL")
                .bind(id).bind(v.interval_seconds).execute(&mut *tx).await?;
        }
        id
    } else {
        sqlx::query_scalar("INSERT INTO blocklists(name,endpoint,target_type,description,enabled,interval_seconds,timeout_ms,max_retries,priority,settings,delisting_url,provider_id) VALUES($1,$2,$3,$4,COALESCE($5,false),$6,$7,$8,$9,$10,COALESCE($11,''),$12) RETURNING id")
          .bind(&v.name).bind(&v.endpoint).bind(&v.target_type).bind(&v.description).bind(v.enabled).bind(v.interval_seconds)
          .bind(v.timeout_ms).bind(v.max_retries).bind(v.priority).bind(&v.settings).bind(v.delisting_url.as_deref()).bind(v.provider_id).fetch_one(&mut *tx).await?
    };
    tx.commit().await?;
    worker::wake(&state.pool, "queue").await;
    result_id(id)
}
#[derive(Deserialize)]
struct SettingInput {id:Option<i64>,provider_id:i64,key:String,value:Option<Value>,#[serde(default)] secret:bool}
async fn save_setting(state:web::Data<AppState>,v:web::Json<SettingInput>)->ApiResult {
    if !dns::valid_key(&v.key){return Err(ApiError::bad("Use only letters, numbers and underscores in setting key"));}
    let id=if let Some(id)=v.id {
        if let Some(value)=&v.value {
            sqlx::query_scalar("UPDATE provider_settings SET key=$1,value=$2,secret=$3,updated_at=now() WHERE id=$4 AND provider_id=$5 RETURNING id")
                .bind(&v.key).bind(value).bind(v.secret).bind(id).bind(v.provider_id).fetch_one(&state.pool).await?
        } else if v.secret {
            sqlx::query_scalar("UPDATE provider_settings SET key=$1,updated_at=now() WHERE id=$2 AND provider_id=$3 AND secret RETURNING id")
                .bind(&v.key).bind(id).bind(v.provider_id).fetch_one(&state.pool).await?
        } else {return Err(ApiError::bad("A setting value is required"));}
    } else {
        let value=v.value.as_ref().ok_or_else(||ApiError::bad("A setting value is required"))?;
        sqlx::query_scalar("INSERT INTO provider_settings(provider_id,key,value,secret) VALUES($1,$2,$3,$4) RETURNING id")
            .bind(v.provider_id).bind(&v.key).bind(value).bind(v.secret).fetch_one(&state.pool).await?
    };
    result_id(id)
}

#[derive(Deserialize)]
struct CodeInput {
    id:Option<i64>,blocklist_id:i64,response_type:String,code:String,name:String,
    #[serde(default)] description:String,result_type:String,severity:String,
    #[serde(default)] notify:bool,
    #[serde(default="true_value")] enabled:bool,
}
async fn save_code(state:web::Data<AppState>,v:web::Json<CodeInput>)->ApiResult {
    text(&v.name,"name",160,true)?;text(&v.description,"description",4000,false)?;
    let code=match v.response_type.as_str(){
      "a"=>v.code.parse::<std::net::Ipv4Addr>().map_err(|_|ApiError::bad("Expected IPv4 response code"))?.to_string(),
      "dns"=>{let code=v.code.to_uppercase();if !matches!(code.as_str(),"NXDOMAIN"|"NODATA"){return Err(ApiError::bad("Supported DNS response codes: NXDOMAIN and NODATA"));} code},
      _=>return Err(ApiError::bad("Invalid response type")),
    };
    let id=if let Some(id)=v.id {
        sqlx::query_scalar("UPDATE response_codes SET response_type=$1,code=$2,name=$3,description=$4,result_type=$5,severity=$6,notify=$7,enabled=$8 WHERE id=$9 AND blocklist_id=$10 RETURNING id")
        .bind(&v.response_type).bind(&code).bind(&v.name).bind(&v.description).bind(&v.result_type).bind(&v.severity).bind(v.notify).bind(v.enabled).bind(id).bind(v.blocklist_id).fetch_one(&state.pool).await?
    } else {
        sqlx::query_scalar("INSERT INTO response_codes(response_type,code,name,description,result_type,severity,notify,enabled,blocklist_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id")
        .bind(&v.response_type).bind(&code).bind(&v.name).bind(&v.description).bind(&v.result_type).bind(&v.severity).bind(v.notify).bind(v.enabled).bind(v.blocklist_id).fetch_one(&state.pool).await?
    };
    result_id(id)
}

#[derive(Deserialize)]
struct IpInput {
    id:Option<i64>,ip_address:String,
    #[serde(default)] hostname:String,
    #[serde(default)] description:String,
    #[serde(default="true_value")] enabled:bool,
    #[serde(default)] archived:bool,
}
async fn save_ip(state:web::Data<AppState>,v:web::Json<IpInput>)->ApiResult {
    let ip=v.ip_address.trim().parse::<IpAddr>().map_err(|_|ApiError::bad("Enter a single IPv4 or IPv6 address, not a CIDR range"))?.to_string();
    text(&v.hostname,"hostname",255,false)?;text(&v.description,"description",4000,false)?;
    let id=if let Some(id)=v.id{
        sqlx::query_scalar("UPDATE monitored_ips SET hostname=$1,ptr_checked_at=CASE WHEN hostname<>'' AND $1='' THEN NULL ELSE ptr_checked_at END,ptr_requested_at=CASE WHEN $1<>'' OR NOT $3 OR $4 THEN NULL ELSE ptr_requested_at END,description=$2,enabled=$3,archived_at=CASE WHEN $4 THEN COALESCE(archived_at,now()) ELSE NULL END,updated_at=now() WHERE id=$5 AND ip_address=$6::text::inet RETURNING id")
          .bind(&v.hostname).bind(&v.description).bind(v.enabled&&!v.archived).bind(v.archived).bind(id).bind(&ip).fetch_one(&state.pool).await?
    } else{
        sqlx::query_scalar("INSERT INTO monitored_ips(ip_address,hostname,description,enabled,archived_at) VALUES($1::text::inet,$2,$3,$4,CASE WHEN $5 THEN now() ELSE NULL END) RETURNING id")
          .bind(&ip).bind(&v.hostname).bind(&v.description).bind(v.enabled&&!v.archived).bind(v.archived).fetch_one(&state.pool).await?
    };
    result_id(id)
}
#[derive(Deserialize)]
struct EnabledInput { enabled:bool }

async fn set_provider_enabled(state:web::Data<AppState>,id:web::Path<i64>,v:web::Json<EnabledInput>)->ApiResult {
    let changed=sqlx::query("UPDATE providers SET enabled=$1,updated_at=now() WHERE id=$2")
        .bind(v.enabled).bind(id.into_inner()).execute(&state.pool).await?.rows_affected();
    if changed==0 { return Err(ApiError::not_found()); }
    data_of(json!({"ok":true}))
}
async fn set_blocklist_enabled(state:web::Data<AppState>,id:web::Path<i64>,v:web::Json<EnabledInput>)->ApiResult {
    let changed=sqlx::query("UPDATE blocklists SET enabled=$1,updated_at=now() WHERE id=$2")
        .bind(v.enabled).bind(id.into_inner()).execute(&state.pool).await?.rows_affected();
    if changed==0 { return Err(ApiError::not_found()); }
    data_of(json!({"ok":true}))
}

// Only the selected scope is made due. Do not disable or reschedule unrelated lists.
async fn queue_checks(state:&AppState,ip:Option<i64>,provider:Option<i64>,list:Option<i64>)->ApiResult {
    let count=sqlx::query("INSERT INTO ip_blocklist_state(ip_id,blocklist_id,next_check_at,manual_requested_at)
        SELECT i.id,b.id,now(),CASE WHEN $1::bigint IS NOT NULL THEN clock_timestamp() ELSE NULL END
        FROM monitored_ips i CROSS JOIN blocklists b JOIN providers p ON p.id=b.provider_id
        WHERE i.enabled AND i.archived_at IS NULL AND p.enabled AND b.enabled
        AND ($1::bigint IS NULL OR i.id=$1) AND ($2::bigint IS NULL OR p.id=$2)
        AND ($3::bigint IS NULL OR b.id=$3)
        AND (b.target_type='ip' OR (b.target_type='ipv4' AND family(i.ip_address)=4)
          OR (b.target_type='ipv6' AND family(i.ip_address)=6))
        ON CONFLICT (ip_id,blocklist_id) DO UPDATE SET next_check_at=now(),
            manual_requested_at=COALESCE(EXCLUDED.manual_requested_at,ip_blocklist_state.manual_requested_at)")
        .bind(ip).bind(provider).bind(list).execute(&state.pool).await?.rows_affected();
    if count > 0 {
        if ip.is_some() { state.manual_wake.notify_one(); }
        worker::wake(&state.pool, if ip.is_some() { "manual" } else { "queue" }).await;
    }
    data_of(json!({"queued":count}))
}
#[derive(Deserialize)]
struct CheckIpFilter { blocklist_id:Option<i64> }
async fn check_ip_now(state:web::Data<AppState>,id:web::Path<i64>,q:web::Query<CheckIpFilter>)->ApiResult {
    queue_checks(state.get_ref(),Some(id.into_inner()),None,q.blocklist_id).await
}
async fn check_provider_now(state:web::Data<AppState>,id:web::Path<i64>)->ApiResult {
    queue_checks(state.get_ref(),None,Some(id.into_inner()),None).await
}
async fn check_blocklist_now(state:web::Data<AppState>,id:web::Path<i64>)->ApiResult {
    queue_checks(state.get_ref(),None,None,Some(id.into_inner())).await
}
async fn queue_ptr(state:web::Data<AppState>,id:web::Path<i64>)->ApiResult {
    let count=sqlx::query("UPDATE monitored_ips SET ptr_requested_at=clock_timestamp() WHERE id=$1 AND hostname='' AND enabled AND archived_at IS NULL")
        .bind(id.into_inner()).execute(&state.pool).await?.rows_affected();
    if count>0 { state.ptr_wake.notify_one(); }
    data_of(json!({"queued":count}))
}
async fn ack_all_events(state:web::Data<AppState>)->ApiResult {
    let count=sqlx::query("UPDATE status_events SET acknowledged_at=now() WHERE acknowledged_at IS NULL")
        .execute(&state.pool).await?.rows_affected();
    data_of(json!({"acknowledged":count}))
}
async fn test_blocklist(state:web::Data<AppState>,id:web::Path<i64>)->ApiResult {
    let exists:bool=sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM blocklists WHERE id=$1)").bind(*id).fetch_one(&state.pool).await?;
    if !exists{return Err(ApiError::not_found());}
    let result=worker::test_list(&state,id.into_inner()).await.map_err(|_|ApiError::internal())?;
    data_of(result)
}
async fn ack_event(state:web::Data<AppState>,id:web::Path<i64>)->ApiResult {
    let count=sqlx::query("UPDATE status_events SET acknowledged_at=COALESCE(acknowledged_at,now()) WHERE id=$1")
      .bind(id.into_inner()).execute(&state.pool).await?.rows_affected();
    if count==0{return Err(ApiError::not_found());}
    data_of(json!({"ok":true}))
}

#[derive(Deserialize)]
struct BulkInput { addresses:String }
async fn bulk_ips(state:web::Data<AppState>,v:web::Json<BulkInput>)->ApiResult {
    let tokens=v.addresses.split(|c:char| c.is_whitespace() || c==',' || c==';').filter(|s|!s.is_empty()).collect::<Vec<_>>();
    if tokens.is_empty() || tokens.len()>2000 {return Err(ApiError::bad("Provide between 1 and 2000 IP addresses"));}
    let mut canonical=std::collections::BTreeSet::new();
    for token in &tokens {
        let ip=token.parse::<IpAddr>().map_err(|_|ApiError::bad(format!("Invalid IP: {}",token.chars().take(50).collect::<String>())))?;
        canonical.insert(ip.to_string());
    }
    let mut tx=state.pool.begin().await?;
    let mut inserted=0u64;
    for ip in canonical {
        inserted+=sqlx::query("INSERT INTO monitored_ips(ip_address,ptr_requested_at) VALUES($1::text::inet,clock_timestamp()) ON CONFLICT(ip_address) DO NOTHING")
            .bind(ip).execute(&mut *tx).await?.rows_affected();
    }
    tx.commit().await?;
    if inserted>0 { state.ptr_wake.notify_one(); }
    data_of(json!({"inserted":inserted,"skipped":tokens.len() as u64-inserted,"ptr_queued":inserted}))
}


#[cfg(test)]
mod routing_tests {
    #[actix_web::test]
    async fn post_without_custom_headers_reaches_validation() {
        use actix_web::{test, web, App};
        let pool=sqlx::postgres::PgPoolOptions::new()
            .connect_lazy("postgresql://test:test@127.0.0.1:1/test").unwrap();
        let state=super::AppState { pool, resolver:"127.0.0.1:5353".into(), manual_wake:Default::default(), ptr_wake:Default::default() };
        let app=test::init_service(App::new().app_data(web::Data::new(state)).configure(super::configure)).await;
        let req=test::TestRequest::post().uri("/providers")
            .set_json(serde_json::json!({"name":"","slug":"test"})).to_request();
        assert_eq!(test::call_service(&app,req).await.status(),actix_web::http::StatusCode::BAD_REQUEST);
        let req=test::TestRequest::post().uri("/providers")
            .insert_header(("Sec-Fetch-Site","cross-site"))
            .set_json(serde_json::json!({"name":"","slug":"test"})).to_request();
        let status=test::call_service(&app,req).await.status();
        assert!(status.is_client_error() && status!=actix_web::http::StatusCode::BAD_REQUEST);
    }
}
