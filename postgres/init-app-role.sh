#!/bin/sh
set -eu

: "${POSTGRES_USER:?POSTGRES_USER is required}"
: "${POSTGRES_DB:?POSTGRES_DB is required}"
: "${APP_DB_PASSWORD:?APP_DB_PASSWORD is required}"

psql \
    --set=ON_ERROR_STOP=1 \
    --username="$POSTGRES_USER" \
    --dbname="$POSTGRES_DB" \
    --set=db_name="$POSTGRES_DB" \
    --set=app_user="es-ip-sentinel" <<'SQL'

\getenv app_password APP_DB_PASSWORD

BEGIN;

CREATE ROLE :"app_user" LOGIN PASSWORD :'app_password';

ALTER DATABASE :"db_name" OWNER TO :"app_user";

ALTER SCHEMA public OWNER TO :"app_user";

REVOKE CREATE ON SCHEMA public FROM PUBLIC;

COMMIT;

SQL