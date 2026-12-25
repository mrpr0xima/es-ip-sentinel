-- SCHEMA: add as migrations/0005_delisting_and_ptr.sql (SQLx).
-- Also safe to execute manually once in DBeaver; does not rewrite existing data.
ALTER TABLE blocklists
    ADD COLUMN IF NOT EXISTS delisting_url text NOT NULL DEFAULT '';
ALTER TABLE monitored_ips
    ADD COLUMN IF NOT EXISTS ptr_checked_at timestamptz;
CREATE INDEX IF NOT EXISTS monitored_ips_ptr_pending_idx
    ON monitored_ips (id)
    WHERE enabled AND archived_at IS NULL AND hostname = '' AND ptr_checked_at IS NULL;
