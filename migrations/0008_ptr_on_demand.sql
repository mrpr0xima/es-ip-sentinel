-- Separate "never checked" from "explicitly queued". Do NOT backfill old rows.
ALTER TABLE monitored_ips ADD COLUMN ptr_requested_at timestamptz;

DROP INDEX IF EXISTS monitored_ips_ptr_pending_idx;
CREATE INDEX monitored_ips_ptr_requested_idx ON monitored_ips(id)
    WHERE enabled AND archived_at IS NULL AND hostname='' AND ptr_requested_at IS NOT NULL;

-- Notify only explicit requests, and deliver only after the transaction commits.
-- Identical NOTIFY messages in a bulk import transaction are coalesced by PG.
CREATE FUNCTION ip_sentinel_ptr_requested() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    PERFORM pg_notify('ip_sentinel_scheduler', 'ptr');
    RETURN NULL;
END;
$$;
CREATE TRIGGER ip_sentinel_ptr_requested_after_write
    AFTER INSERT OR UPDATE OF ptr_requested_at, enabled, archived_at, hostname ON monitored_ips
    FOR EACH ROW WHEN (NEW.ptr_requested_at IS NOT NULL AND NEW.enabled AND NEW.archived_at IS NULL AND NEW.hostname = '')
    EXECUTE FUNCTION ip_sentinel_ptr_requested();
