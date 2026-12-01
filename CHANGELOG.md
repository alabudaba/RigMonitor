# RigMonitor release notes

## 2.0.0-rc.4 · local preparation, 1 December 2026

- Added offline and website licensing documents, dependency inventories, source packages and SHA-256 checksums.
- Added verified GitHub Release download redirects and production packaging without the Windows EXE.
- Updated RigMonitor branding, README, synthetic screenshots and contribution/publication instructions.
- Preserved the existing rc.3 tag and telemetry protocol. Public distribution remains blocked by the licensing findings documented in docs/licensing-status.json.

## 2.0.0-rc.2 · 1 December 2026

- Added same-tab Guest and account setup using a mode-bound, single-use loopback challenge. Existing tray pairing and verification codes remain available.
- Made dashboard startup opt-in, preserved monitor pause and guest suspension across restarts, and added version-aware single-instance handling and per-user uninstall.
- Embedded the production origin. Browser approval displays the intended account, and the backend checks that the confirming session still belongs to it.
- Removed duplicate live NVIDIA queries, reduced repeated storage and optional provider queries, and cached the public inventory. The telemetry schema remains v1.

## 2.0.0-rc.1 · 30 November 2026

- Migrated the recovered x64 Windows application to self-contained .NET 10. Retained its tray, local dashboard and optional trusted-LAN pairing.
- Added read-only browser guest sessions with explicit Windows consent, exact origin checks, local-only transport and a ten-minute lifetime.
- Added account linking, user-bound DPAPI storage, outbound telemetry, reconnection, pause/resume and server-side device revocation.
- Added a plain HTML website with account and device management, live graphs, inventory, sensor availability, privacy and local release download.
- Added transactional SQLite migrations, expiring sessions, password changes, deletion, pairing denial, WebSocket viewers and bounded live history.
- Added release packaging, integration tests, costed Fly configuration and deployment instructions. The candidate is unsigned and has only been validated locally.

See TEST_REPORT.md for the tested system, measurements and open release gates.
