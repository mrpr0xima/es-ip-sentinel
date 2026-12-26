-- Additive only: no changes to existing provider/list/IP/history rows.
CREATE TABLE ip_sentinel_catalog_revision (
    id smallint PRIMARY KEY CHECK (id = 1),
    epoch text NOT NULL DEFAULT md5(random()::text || clock_timestamp()::text),
    revision bigint NOT NULL DEFAULT 0
);
INSERT INTO ip_sentinel_catalog_revision(id) VALUES (1);

CREATE FUNCTION ip_sentinel_catalog_changed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    UPDATE ip_sentinel_catalog_revision SET revision = revision + 1 WHERE id = 1;
    PERFORM pg_notify('ip_sentinel_scheduler', 'config');
    RETURN NULL;
END;
$$;

CREATE TRIGGER ip_sentinel_providers_changed AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON providers
    FOR EACH STATEMENT EXECUTE FUNCTION ip_sentinel_catalog_changed();
CREATE TRIGGER ip_sentinel_blocklists_changed AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON blocklists
    FOR EACH STATEMENT EXECUTE FUNCTION ip_sentinel_catalog_changed();
CREATE TRIGGER ip_sentinel_provider_settings_changed AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON provider_settings
    FOR EACH STATEMENT EXECUTE FUNCTION ip_sentinel_catalog_changed();
CREATE TRIGGER ip_sentinel_codes_changed AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON response_codes
    FOR EACH STATEMENT EXECUTE FUNCTION ip_sentinel_catalog_changed();

CREATE FUNCTION ip_sentinel_wake_scheduler() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    PERFORM pg_notify('ip_sentinel_scheduler', 'ips');
    RETURN NULL;
END;
$$;
CREATE TRIGGER ip_sentinel_ips_changed AFTER INSERT OR DELETE OR TRUNCATE ON monitored_ips
    FOR EACH STATEMENT EXECUTE FUNCTION ip_sentinel_wake_scheduler();
-- Background PTR writes only hostname/ptr_checked_at/updated_at, so they do not wake themselves.
CREATE TRIGGER ip_sentinel_ips_activity_changed AFTER UPDATE OF enabled, archived_at, ip_address ON monitored_ips
    FOR EACH STATEMENT EXECUTE FUNCTION ip_sentinel_wake_scheduler();

CREATE FUNCTION ip_sentinel_wake_notifications() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    PERFORM pg_notify('ip_sentinel_notifications', 'config');
    RETURN NULL;
END;
$$;
CREATE TRIGGER ip_sentinel_notification_settings_changed AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON notification_settings
    FOR EACH STATEMENT EXECUTE FUNCTION ip_sentinel_wake_notifications();
CREATE TRIGGER ip_sentinel_notification_schedule_changed AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON notification_schedule
    FOR EACH STATEMENT EXECUTE FUNCTION ip_sentinel_wake_notifications();
CREATE TRIGGER ip_sentinel_notification_recipients_changed AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON notification_recipients
    FOR EACH STATEMENT EXECUTE FUNCTION ip_sentinel_wake_notifications();

CREATE INDEX IF NOT EXISTS monitored_ips_ptr_pending_idx ON monitored_ips(id)
    WHERE enabled AND archived_at IS NULL AND hostname='' AND ptr_checked_at IS NULL;

-- Durable priority for an explicit check of ONE IP. Existing jobs remain ordinary.
ALTER TABLE ip_blocklist_state ADD COLUMN manual_requested_at timestamptz;
CREATE INDEX ip_blocklist_manual_due_idx ON ip_blocklist_state(manual_requested_at,next_check_at)
    WHERE manual_requested_at IS NOT NULL;
