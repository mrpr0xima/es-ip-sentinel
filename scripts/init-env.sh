#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
if [ -f .env ]; then echo ".env already exists; refusing to overwrite"; exit 1; fi
umask 077
password=$(openssl rand -hex 24)
admin_password=$(openssl rand -hex 24)
printf 'POSTGRES_PASSWORD=%s\nPOSTGRES_ADMIN_PASSWORD=%s\nAPP_PORT=8080\n' "$password" "$admin_password" > .env
echo ".env created."
