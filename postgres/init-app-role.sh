#!/bin/sh
set -eu
# docker-entrypoint-initdb.d: executed once for a new PostgreSQL data volume.
psql --set=ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  --set=app_password="$APP_DB_PASSWORD" <<'SQL'
CREATE ROLE nakhliebnik LOGIN PASSWORD :'app_password';
ALTER DATABASE nakhliebnik OWNER TO nakhliebnik;
ALTER SCHEMA public OWNER TO nakhliebnik;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
SQL
