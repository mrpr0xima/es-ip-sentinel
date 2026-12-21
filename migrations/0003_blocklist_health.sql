CREATE TABLE blocklist_health (
    blocklist_id bigint PRIMARY KEY REFERENCES blocklists(id),
    checked_at timestamptz NOT NULL DEFAULT now(),
    status text NOT NULL CHECK(status IN ('healthy','failed','not_configured','config_error')),
    message text NOT NULL DEFAULT ''
);
