#!/bin/sh
# Read-only checks against a running IP-Sentinel instance; no DNSBL/provider changes.
set -eu
base=${1:-http://127.0.0.1:8080}
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT INT TERM
for endpoint in health dashboard catalog ips providers provider-settings response-codes blocklist-health events/unread-count notifications; do
    curl -fsS "$base/api/$endpoint" -o /dev/null
    printf 'OK GET /api/%s\n' "$endpoint"
done

curl -fsS -D "$tmp/headers" -o "$tmp/catalog" "$base/api/catalog"
etag=$(awk 'tolower($1)=="etag:" {$1="";sub(/^ /,"");sub(/\r$/,"");print;exit}' "$tmp/headers")
test -n "$etag"
status=$(curl -fsS -o /dev/null -w '%{http_code}' -H "If-None-Match: $etag" "$base/api/catalog")
test "$status" = "304" || { echo "Expected 304 from unchanged catalog; got $status"; exit 1; }
printf 'OK catalog ETag: %s\n' "$status"

printf '\nBytes per response (identity encoding):\n'
for endpoint in snapshot dashboard catalog blocklist-health events/unread-count health; do
    curl -fsS -H 'Accept-Encoding: identity' -o /dev/null -w "$endpoint: %{size_download}\n" "$base/api/$endpoint"
done
printf '\nBytes per response (compression negotiated):\n'
for endpoint in dashboard catalog blocklist-health events/unread-count health; do
    curl -fsS --compressed -o /dev/null -w "$endpoint: %{size_download}\n" "$base/api/$endpoint"
done
