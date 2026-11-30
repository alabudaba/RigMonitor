# Release notes

## 2.0.0-rc.1 · 30 November 2026

- Migrated the recovered x64 Windows application to self-contained .NET 10. Retained its tray, local dashboard and optional trusted-LAN pairing.
- Added read-only browser guest sessions with explicit Windows consent, exact origin checks, local-only transport and a ten-minute lifetime.
- Added account linking, user-bound DPAPI storage, outbound telemetry, reconnection, pause/resume and server-side device revocation.
- Added a plain HTML website with account and device management, live graphs, inventory, sensor availability, privacy and local release download.
- Added transactional SQLite migrations, expiring sessions, password changes, deletion, pairing denial, WebSocket viewers and bounded live history.
- Added release packaging, integration tests, costed Fly configuration and deployment instructions. The candidate is unsigned and has only been validated locally.

See TEST_REPORT.md for the tested system, measurements and open release gates.
