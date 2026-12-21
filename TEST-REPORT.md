# Validation report

Executed in generation environment:
- JavaScript syntax check: passed.
- Dependency-free DOM-model tests: passed (all pages/settings, edit forms, secret redaction behavior).
- Shell syntax checks: passed.
- Compose YAML and TOML parsing: checked.
- File/archive integrity: checked before delivery.

Not executed:
- Rust compile, Rust unit tests (Cargo and rustc unavailable).
- PostgreSQL migrations and API/DNS integration (Docker/PG/Unbound unavailable).
- Native AMD64/ARM64 builds and static-link verification (Docker unavailable).
- Real browser UI smoke: launch attempted, Chromium executable missing. Test source is included.
- Live DNSBL query: intentionally not performed; templates disabled.

This is an uncompiled MVP source distribution, not a verified production build.
