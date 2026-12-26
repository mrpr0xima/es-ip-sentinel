-- Apply after 0005_delisting_and_ptr.sql; SQLx runs this automatically.
CREATE TABLE IF NOT EXISTS notification_settings (
    id smallint PRIMARY KEY CHECK (id = 1),
    enabled boolean NOT NULL DEFAULT true,
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS notification_schedule (
    minute_of_day smallint PRIMARY KEY CHECK (minute_of_day BETWEEN 0 AND 1439)
);
-- Only seed on first migration; do not resurrect times edited later.
WITH first_setup AS (
    INSERT INTO notification_settings(id) VALUES (1) ON CONFLICT DO NOTHING RETURNING id
)
INSERT INTO notification_schedule(minute_of_day)
SELECT m FROM first_setup CROSS JOIN (VALUES (540), (1020)) AS defaults(m)
ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS notification_recipients (
    email text PRIMARY KEY CHECK (length(email) BETWEEN 3 AND 254 AND email=lower(btrim(email))),
    enabled boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- Local Kyiv time, one slot per calendar day and selected HH:MM.
CREATE TABLE IF NOT EXISTS notification_runs (
    local_slot timestamp PRIMARY KEY,
    report_at timestamptz NOT NULL DEFAULT now(),
    status text NOT NULL CHECK (status IN ('queued','empty','no_recipients','no_key')),
    affected_ip_count integer NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS notification_outbox (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    local_slot timestamp NOT NULL REFERENCES notification_runs(local_slot),
    recipient_email text NOT NULL,
    part integer NOT NULL CHECK (part > 0),
    payload jsonb NOT NULL,
    status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sending','sent','failed','uncertain','cancelled')),
    attempts integer NOT NULL DEFAULT 0,
    next_attempt_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL DEFAULT now() + interval '1 hour',
    claimed_at timestamptz,
    sent_at timestamptz,
    last_error text,
    UNIQUE(local_slot,recipient_email,part)
);
CREATE INDEX IF NOT EXISTS notification_outbox_due_idx
    ON notification_outbox(next_attempt_at,id) WHERE status='pending';
