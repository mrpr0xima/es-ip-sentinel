#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
docker compose config --quiet
docker build --target test --tag es-ip-sentinel-test .
docker compose up -d --build --wait
port=$(sed -n 's/^APP_PORT=//p' .env | head -1)
curl -fsS "http://127.0.0.1:${port:-8080}/api/health"
sh scripts/verify-optimization.sh "http://127.0.0.1:${port:-8080}"
docker compose exec -T unbound unbound-checkconf /etc/unbound/unbound.conf
printf '\nSmoke check passed. No disabled providers were activated.\n'
