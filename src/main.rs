mod api;
mod dns;
mod worker;
mod notifications;
mod wakeup;

use actix_files::Files;
use actix_web::{web, App, HttpServer, middleware::{Compress, DefaultHeaders}};
use anyhow::{Context, Result};
use sqlx::postgres::PgPoolOptions;
use std::{env, time::Duration};
use tracing_subscriber::EnvFilter;

#[derive(Clone)]
pub struct AppState {
    pub pool: sqlx::PgPool,
    pub resolver: String,
    pub manual_wake: std::sync::Arc<tokio::sync::Notify>,
    pub ptr_wake: std::sync::Arc<tokio::sync::Notify>,
}
fn env_or(key: &str, fallback: &str) -> String {
    env::var(key).unwrap_or_else(|_| fallback.into())
}

#[actix_web::main]
async fn main() -> Result<()> {
    tracing_subscriber::fmt().with_env_filter(EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info,sqlx=warn,hickory_resolver=off,hickory_proto=off"))).init();
    let db = env::var("DATABASE_URL").context("DATABASE_URL is required")?;
    let pool = PgPoolOptions::new().max_connections(10)
        .acquire_timeout(Duration::from_secs(10)).connect(&db).await?;
    sqlx::migrate!("./migrations").run(&pool).await?;
    let state = AppState { pool, resolver: env_or("DNS_RESOLVER", "unbound:5353"), manual_wake: Default::default(), ptr_wake: Default::default() };
    let worker_task = tokio::spawn(worker::run(state.clone()));
    let notification_task = tokio::spawn(notifications::run(state.clone()));
    let bind_address = env_or("BIND_ADDRESS", "127.0.0.1:8080");
    let static_dir = env_or("STATIC_DIR", "./static");
    tracing::info!(bind = %bind_address, "IP Sentinel started");
    let result = HttpServer::new(move || {
        App::new()
            .app_data(web::Data::new(state.clone()))
            .app_data(web::JsonConfig::default().limit(128 * 1024))
            .wrap(Compress::default())
            .wrap(DefaultHeaders::new()
                .add(("X-Content-Type-Options","nosniff"))
                .add(("X-Frame-Options","DENY"))
                .add(("Referrer-Policy","no-referrer"))
                .add(("Content-Security-Policy","default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")))
            .service(web::scope("/api").configure(api::configure))
            .service(Files::new("/", &static_dir).index_file("index.html"))
    }).workers(1).bind(bind_address)?.run().await;
    worker_task.abort();
    notification_task.abort();
    result?;
    Ok(())
}
