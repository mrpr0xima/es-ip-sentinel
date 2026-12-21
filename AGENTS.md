# es-ip-sentinel — зафіксований контекст

Do not silently replace agreed architectural decisions:
- Rust + Actix Web, PostgreSQL, HTML/CSS/Vanilla JS. No Axum, SQLite, Angular, React, or Node.js in runtime.
- Alpine Linux; musl static Rust builds for AMD64 and ARM64; Docker Compose.
- DNSBL providers, list parameters, IPs, provider settings and response-code interpretation are DB-driven and edited through UI. Preserve provider/list foreign-key relationships and result-code history.
- Use dedicated recursive Unbound; do not forward DNSBL traffic to public resolvers. Never classify provider errors or transport failures as clean reputation.
- Internal-only prototype, about 200 IPs checked hourly by default. Do not enable paid APIs or access external providers without operator configuration.
- Manual IP entry/import first. SPF import and PMTA/VMTA are deferred. No automatic suspension of mail streams.
- Maintain historical records, archived IPs, last successful reputation separately from last attempt.
- Any architectural changes or new external dependencies must be explicitly noted and justified. Follow README.md for current implementation and TEST-REPORT.md for verified limits.
