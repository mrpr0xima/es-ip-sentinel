#!/bin/sh
set -eu
anchor=/var/lib/unbound/root.key
# unbound-anchor returns 1 when it used/updated its trust anchor.
if [ ! -s "$anchor" ]; then
    unbound-anchor -a "$anchor" || true
fi
if [ ! -s "$anchor" ]; then
    echo "DNSSEC root key initialization failed" >&2
    exit 1
fi
unbound-checkconf /etc/unbound/unbound.conf
exec unbound -d -c /etc/unbound/unbound.conf
