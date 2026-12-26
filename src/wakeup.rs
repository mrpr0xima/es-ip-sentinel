// PostgreSQL notifications are only wake-up hints: the DB remains the durable queue.
use sqlx::{postgres::PgListener, PgPool};
use std::time::Duration;

pub async fn connect(pool: &PgPool, channel: &str) -> Option<PgListener> {
    let mut listener = match PgListener::connect_with(pool).await {
        Ok(listener) => listener,
        Err(_) => { tracing::warn!("Database listener unavailable; using timed fallback"); return None; }
    };
    if listener.listen(channel).await.is_err() {
        tracing::warn!("Database LISTEN unavailable; using timed fallback");
        return None;
    }
    Some(listener)
}

pub async fn wait(listener: &mut Option<PgListener>, delay: Duration) -> Option<String> {
    if let Some(conn) = listener.as_mut() {
        match tokio::time::timeout(delay, conn.try_recv()).await {
            Ok(Ok(Some(notification))) => return Some(notification.payload().to_owned()),
            Ok(Ok(None)) | Ok(Err(_)) => {
                tracing::warn!("Database listener disconnected; using timed fallback");
                *listener = None;
                // Reconcile immediately after disconnect; missed notifications are not durable.
                return Some("reconnect".into());
            }
            Err(_) => return None,
        }
    }
    tokio::time::sleep(delay).await;
    None
}
