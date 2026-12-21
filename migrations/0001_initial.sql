CREATE TABLE providers (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL CHECK (length(trim(name)) > 0),
    slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9][a-z0-9_-]*$'),
    description text NOT NULL DEFAULT '',
    website_url text NOT NULL DEFAULT '',
    documentation_url text NOT NULL DEFAULT '',
    terms_url text NOT NULL DEFAULT '',
    enabled boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE blocklists (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    provider_id bigint NOT NULL REFERENCES providers(id),
    name text NOT NULL CHECK (length(trim(name)) > 0),
    engine text NOT NULL DEFAULT 'dnsbl' CHECK (engine = 'dnsbl'),
    target_type text NOT NULL DEFAULT 'ip' CHECK (target_type IN ('ip','ipv4','ipv6')),
    endpoint text NOT NULL CHECK (length(trim(endpoint)) > 0),
    description text NOT NULL DEFAULT '',
    enabled boolean NOT NULL DEFAULT false,
    interval_seconds integer NOT NULL DEFAULT 3600 CHECK (interval_seconds BETWEEN 300 AND 604800),
    timeout_ms integer NOT NULL DEFAULT 5000 CHECK (timeout_ms BETWEEN 500 AND 30000),
    max_retries integer NOT NULL DEFAULT 1 CHECK (max_retries BETWEEN 0 AND 3),
    priority integer NOT NULL DEFAULT 100,
    settings jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(settings) = 'object'),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (provider_id, name)
);
CREATE TABLE provider_settings (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    provider_id bigint NOT NULL REFERENCES providers(id),
    key text NOT NULL CHECK (key ~ '^[a-zA-Z0-9_]+$'),
    value jsonb NOT NULL,
    secret boolean NOT NULL DEFAULT false,
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(provider_id, key)
);
CREATE TABLE response_codes (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    blocklist_id bigint NOT NULL REFERENCES blocklists(id),
    response_type text NOT NULL CHECK (response_type IN ('a','dns')),
    code text NOT NULL,
    name text NOT NULL,
    description text NOT NULL DEFAULT '',
    result_type text NOT NULL CHECK (result_type IN ('listed','not_listed','provider_error','unknown')),
    severity text NOT NULL DEFAULT 'info' CHECK (severity IN ('info','warning','critical')),
    notify boolean NOT NULL DEFAULT false,
    enabled boolean NOT NULL DEFAULT true,
    UNIQUE (blocklist_id,response_type,code)
);
CREATE TABLE monitored_ips (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    ip_address inet NOT NULL UNIQUE CHECK (masklen(ip_address) = CASE family(ip_address) WHEN 4 THEN 32 ELSE 128 END),
    hostname text NOT NULL DEFAULT '',
    description text NOT NULL DEFAULT '',
    enabled boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    archived_at timestamptz
);
CREATE TABLE check_results (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    ip_id bigint NOT NULL REFERENCES monitored_ips(id),
    blocklist_id bigint NOT NULL REFERENCES blocklists(id),
    checked_at timestamptz NOT NULL DEFAULT now(),
    result_type text NOT NULL CHECK (result_type IN ('listed','not_listed','provider_error','transport_error','unknown','config_error')),
    raw_response jsonb NOT NULL DEFAULT '{}'::jsonb,
    duration_ms integer NOT NULL CHECK (duration_ms >= 0),
    error_message text,
    attempts integer NOT NULL DEFAULT 1 CHECK (attempts > 0)
);
CREATE INDEX check_results_history_idx ON check_results (ip_id,blocklist_id,checked_at DESC);
CREATE INDEX check_results_time_idx ON check_results (checked_at DESC);
CREATE TABLE check_result_codes (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    check_result_id bigint NOT NULL REFERENCES check_results(id) ON DELETE CASCADE,
    response_code_id bigint REFERENCES response_codes(id),
    response_type text NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    description text NOT NULL DEFAULT '',
    result_type text NOT NULL,
    severity text NOT NULL,
    notify boolean NOT NULL DEFAULT false,
    UNIQUE(check_result_id,response_type,code)
);
CREATE TABLE ip_blocklist_state (
    ip_id bigint NOT NULL REFERENCES monitored_ips(id),
    blocklist_id bigint NOT NULL REFERENCES blocklists(id),
    current_status text NOT NULL DEFAULT 'unknown' CHECK (current_status IN ('listed','not_listed','unknown')),
    last_result_type text,
    last_checked_at timestamptz,
    last_success_at timestamptz,
    last_changed_at timestamptz,
    next_check_at timestamptz NOT NULL DEFAULT now(),
    consecutive_errors integer NOT NULL DEFAULT 0,
    last_result_id bigint REFERENCES check_results(id),
    PRIMARY KEY (ip_id,blocklist_id)
);
CREATE INDEX ip_blocklist_due_idx ON ip_blocklist_state (next_check_at);
CREATE TABLE status_events (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    ip_id bigint NOT NULL REFERENCES monitored_ips(id),
    blocklist_id bigint NOT NULL REFERENCES blocklists(id),
    result_id bigint REFERENCES check_results(id),
    occurred_at timestamptz NOT NULL DEFAULT now(),
    previous_status text NOT NULL,
    new_status text NOT NULL,
    kind text NOT NULL CHECK(kind IN ('status_change','check_error','check_recovered')),
    severity text NOT NULL CHECK(severity IN ('info','warning','critical')),
    message text NOT NULL,
    acknowledged_at timestamptz
);
CREATE INDEX status_events_time_idx ON status_events (occurred_at DESC);
