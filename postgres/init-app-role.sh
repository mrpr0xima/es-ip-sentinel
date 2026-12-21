#!/bin/sh
set -eu
# docker-entrypoint-initdb.d: executed once for a new PostgreSQL data volume.
psql --set=ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  --set=app_password="$APP_DB_PASSWORD" <<'SQL'
CREATE ROLE es-ip-sentinel LOGIN PASSWORD :'app_password';
ALTER DATABASE es-ip-sentinel OWNER TO es-ip-sentinel;
ALTER SCHEMA public OWNER TO es-ip-sentinel;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
SQL
