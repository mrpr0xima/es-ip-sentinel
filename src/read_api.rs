// Read endpoints used by the browser. Full legacy /snapshot is still available.
use super::{data_of, list_json, ApiResult};
use crate::AppState;
use actix_web::{http::header, web, HttpRequest, HttpResponse};
use serde_json::{json, Value};
use sqlx::PgPool;

// Read the revision before building a potentially large JSON response.
// The epoch prevents a newly initialized database matching an old browser cache.
async fn version(pool: &PgPool) -> Result<String, sqlx::Error> {
    sqlx::query_scalar("SELECT epoch || '-' || revision::text FROM ip_sentinel_catalog_revision WHERE id=1")
        .fetch_one(pool).await
}

fn matches(req: &HttpRequest, tag: &str) -> bool {
    req.headers().get(header::IF_NONE_MATCH).and_then(|v| v.to_str().ok())
        .is_some_and(|v| v.split(',').any(|t| {
            let t = t.trim();
            t == "*" || t.trim_start_matches("W/") == tag.trim_start_matches("W/")
        }))
}

async fn catalog_response(state: web::Data<AppState>, req: HttpRequest, view: &str, query: &str) -> ApiResult {
    let current = format!("W/\"{}-{}\"", view, version(&state.pool).await?);
    if matches(&req, &current) {
        return Ok(HttpResponse::NotModified().insert_header((header::ETAG, current))
            .insert_header((header::CACHE_CONTROL, "private, no-cache")).finish());
    }
    // Use the same transaction snapshot for the ETag and its representation.
    let mut tx = state.pool.begin().await?;
    sqlx::query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY").execute(&mut *tx).await?;
    let rev: String = sqlx::query_scalar("SELECT epoch || '-' || revision::text FROM ip_sentinel_catalog_revision WHERE id=1")
        .fetch_one(&mut *tx).await?;
    let data: Value = sqlx::query_scalar(query).fetch_one(&mut *tx).await?;
    tx.commit().await?;
    Ok(HttpResponse::Ok().insert_header((header::ETAG, format!("W/\"{}-{}\"", view, rev)))
        .insert_header((header::CACHE_CONTROL, "private, no-cache")).json(data))
}

pub async fn catalog(state: web::Data<AppState>, req: HttpRequest) -> ApiResult {
    catalog_response(state, req, "catalog", "SELECT jsonb_build_object(
        'providers', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id',id,'name',name,'enabled',enabled) ORDER BY name),'[]'::jsonb) FROM providers),
        'blocklists', (SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.provider_name,x.name),'[]'::jsonb) FROM
            (SELECT b.id,b.provider_id,p.name AS provider_name,b.name,b.endpoint,b.target_type,b.enabled,b.delisting_url
             FROM blocklists b JOIN providers p ON p.id=b.provider_id) x))").await
}

pub async fn providers(state: web::Data<AppState>, req: HttpRequest) -> ApiResult {
    catalog_response(state, req, "providers", "SELECT jsonb_build_object(
        'providers', (SELECT COALESCE(jsonb_agg(to_jsonb(p) ORDER BY p.name),'[]'::jsonb) FROM providers p),
        'blocklists', (SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.provider_name,x.name),'[]'::jsonb) FROM
            (SELECT b.*,p.name AS provider_name FROM blocklists b JOIN providers p ON p.id=b.provider_id) x))").await
}

pub async fn settings(state: web::Data<AppState>, req: HttpRequest) -> ApiResult {
    catalog_response(state, req, "settings", "SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id',id,'provider_id',provider_id,'key',key,'secret',secret,
        'value',CASE WHEN secret THEN NULL ELSE value END,'updated_at',updated_at) ORDER BY provider_id,key),'[]'::jsonb) FROM provider_settings").await
}

pub async fn codes(state: web::Data<AppState>, req: HttpRequest) -> ApiResult {
    catalog_response(state, req, "codes", "SELECT COALESCE(jsonb_agg(to_jsonb(c) ORDER BY c.blocklist_id,c.response_type,c.code),'[]'::jsonb) FROM response_codes c").await
}

pub async fn blocklist_health(state: web::Data<AppState>) -> ApiResult {
    data_of(list_json(&state.pool, "SELECT COALESCE(jsonb_agg(jsonb_build_object('id',blocklist_id,
        'health_status',status,'health_checked_at',checked_at,'health_message',message) ORDER BY blocklist_id),'[]'::jsonb) FROM blocklist_health").await?)
}

pub async fn unread(state: web::Data<AppState>) -> ApiResult {
    let count: i64 = sqlx::query_scalar("SELECT count(*) FROM status_events WHERE acknowledged_at IS NULL").fetch_one(&state.pool).await?;
    data_of(json!({"unread_events":count}))
}

// Reduce N IP x M lists to one row per IP. Preserve confirmed vs last-attempt
// semantics, active/paused listings, family compatibility and archived rows.
const SUMMARIES: &str = "WITH active_lists AS (
    SELECT b.id,b.target_type FROM blocklists b JOIN providers p ON p.id=b.provider_id WHERE b.enabled AND p.enabled
), state_rows AS (
    SELECT s.*, (i.enabled AND i.archived_at IS NULL AND a.id IS NOT NULL
        AND (a.target_type='ip' OR (a.target_type='ipv4' AND family(i.ip_address)=4)
        OR (a.target_type='ipv6' AND family(i.ip_address)=6))) AS active
    FROM ip_blocklist_state s JOIN monitored_ips i ON i.id=s.ip_id LEFT JOIN active_lists a ON a.id=s.blocklist_id
), counts AS (
    SELECT ip_id, count(*) AS state_count, count(*) FILTER (WHERE current_status='listed') AS listed_count,
        count(*) FILTER (WHERE active AND current_status='listed') AS active_listed_count,
        count(*) FILTER (WHERE active AND last_result_type NOT IN ('listed','not_listed')) AS error_count,
        count(*) FILTER (WHERE active AND current_status='not_listed' AND (last_result_type IS NULL OR last_result_type IN ('listed','not_listed'))) AS clean_count,
        max(last_checked_at) AS last_checked_at
    FROM state_rows GROUP BY ip_id
), summaries AS (
    SELECT i.id,host(i.ip_address) AS ip_address,i.hostname,i.description,i.enabled,i.archived_at,i.ptr_checked_at,i.ptr_requested_at,
        COALESCE(c.state_count,0) AS state_count,COALESCE(c.listed_count,0) AS listed_count,
        COALESCE(c.active_listed_count,0) AS active_listed_count,COALESCE(c.error_count,0) AS error_count,
        COALESCE(c.clean_count,0) AS clean_count,c.last_checked_at,
        (SELECT count(*) FROM active_lists a WHERE a.target_type='ip' OR (a.target_type='ipv4' AND family(i.ip_address)=4)
          OR (a.target_type='ipv6' AND family(i.ip_address)=6)) AS expected_count
    FROM monitored_ips i LEFT JOIN counts c ON c.ip_id=i.id
)";

pub async fn ips(state: web::Data<AppState>) -> ApiResult {
    let query = format!("{} SELECT COALESCE(jsonb_agg(to_jsonb(s) ORDER BY s.archived_at NULLS FIRST,s.ip_address::inet),'[]'::jsonb) FROM summaries s", SUMMARIES);
    data_of(list_json(&state.pool, &query).await?)
}

pub async fn dashboard(state: web::Data<AppState>) -> ApiResult {
    let query = format!("{} SELECT jsonb_build_object(
        'ips', COALESCE(jsonb_agg(to_jsonb(s) ORDER BY s.ip_address::inet) FILTER (WHERE s.enabled AND s.archived_at IS NULL AND (s.active_listed_count>0 OR s.error_count>0)),'[]'::jsonb),
        'active_ips', count(*) FILTER (WHERE s.enabled AND s.archived_at IS NULL),
        'listed_ips', count(*) FILTER (WHERE s.active_listed_count>0),
        'error_ips', count(*) FILTER (WHERE s.error_count>0)
    ) FROM summaries s", SUMMARIES);
    let mut data = list_json(&state.pool, &query).await?;
    data["stats"] = list_json(&state.pool, "SELECT jsonb_build_object('checks_today',COALESCE(sum(total),0),
        'recent',COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.hour),'[]'::jsonb)) FROM (
            SELECT date_trunc('hour',checked_at) AS hour,count(*) AS total,
            count(*) FILTER (WHERE result_type='listed') AS listed,
            count(*) FILTER (WHERE result_type NOT IN ('listed','not_listed')) AS errors
            FROM check_results WHERE checked_at>=now()-interval '24 hours' GROUP BY 1) x").await?;
    data_of(data)
}

pub async fn ip_details(state: web::Data<AppState>, id: web::Path<i64>) -> ApiResult {
    let rows: Value = sqlx::query_scalar("SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.blocklist_id),'[]'::jsonb) FROM (
        SELECT s.*,r.error_message,
        (i.enabled AND i.archived_at IS NULL AND p.enabled AND b.enabled
        AND (b.target_type='ip' OR (b.target_type='ipv4' AND family(i.ip_address)=4) OR (b.target_type='ipv6' AND family(i.ip_address)=6))) AS monitoring_active,
        COALESCE((SELECT jsonb_agg(jsonb_build_object('code',c.code,'name',c.name,'description',c.description,'severity',c.severity,'result_type',c.result_type) ORDER BY c.code)
            FROM check_result_codes c WHERE c.check_result_id=r.id),'[]'::jsonb) AS codes,
        COALESCE((SELECT jsonb_agg(jsonb_build_object('code',c.code,'name',c.name,'description',c.description,'severity',c.severity,'result_type',c.result_type) ORDER BY c.code)
            FROM check_result_codes c WHERE c.check_result_id=confirmed.id),'[]'::jsonb) AS listing_codes
        FROM ip_blocklist_state s JOIN blocklists b ON b.id=s.blocklist_id JOIN providers p ON p.id=b.provider_id
        LEFT JOIN check_results r ON r.id=s.last_result_id JOIN monitored_ips i ON i.id=s.ip_id
        LEFT JOIN LATERAL (SELECT cr.id FROM check_results cr WHERE s.current_status='listed' AND cr.ip_id=s.ip_id
            AND cr.blocklist_id=s.blocklist_id AND cr.result_type='listed' AND cr.checked_at<=s.last_success_at
            ORDER BY cr.checked_at DESC,cr.id DESC LIMIT 1) confirmed ON true
        WHERE s.ip_id=$1) x").bind(id.into_inner()).fetch_one(&state.pool).await?;
    data_of(rows)
}

pub async fn manual_progress(state: web::Data<AppState>, id: web::Path<i64>) -> ApiResult {
    let pending: i64 = sqlx::query_scalar("SELECT count(*) FROM ip_blocklist_state s
        JOIN monitored_ips i ON i.id=s.ip_id JOIN blocklists b ON b.id=s.blocklist_id JOIN providers p ON p.id=b.provider_id
        WHERE s.ip_id=$1 AND s.manual_requested_at IS NOT NULL AND i.enabled AND i.archived_at IS NULL
        AND b.enabled AND p.enabled AND (b.target_type='ip' OR (b.target_type='ipv4' AND family(i.ip_address)=4)
            OR (b.target_type='ipv6' AND family(i.ip_address)=6))")
        .bind(id.into_inner()).fetch_one(&state.pool).await?;
    data_of(json!({"pending":pending}))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn weak_etag_matching() {
        let req = actix_web::test::TestRequest::default().insert_header((header::IF_NONE_MATCH, "\"catalog-a-3\", W/\"other\"")).to_http_request();
        assert!(matches(&req, "W/\"catalog-a-3\""));
        assert!(!matches(&req, "W/\"catalog-a-4\""));
    }
}
