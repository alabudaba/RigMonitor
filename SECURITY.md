# Security architecture

## Trust boundaries

The account service, read-only loopback guest API and recovered local dashboard use independent listeners and credentials. The cloud client constructs telemetry from an allowlist. The public site has no shutdown, process execution, LAN-pairing, filesystem or folder-listing routes. Guest approval suspends the cloud transport. Native HTTP calls carrying credentials disable redirects. Windows stores the linked device ID, origin and bearer together using CurrentUser DPAPI.

The embedded dashboard retains the existing trusted-LAN feature. A user explicitly enables a private-IPv4 TLS listener, compares its self-signed certificate fingerprint and pairs with a short-lived, attempt-limited code. Power and folder access require separate local actions. An approved phone can use those controls. Folder listing checks directories, reparse points, path components, selection version and authorization. The fixed Windows shutdown executable takes a fixed argument selected by the local feature. It is never called by the public interfaces. No sensor drivers are installed. Existing optional LibreHardwareMonitor WMI data are read at the current user's permission level.

## Account service

- Argon2id uses 19 MiB, three iterations and one lane for new hashes. Existing hashes retain their parameters. Verification uses a dummy hash for unknown accounts and limits concurrent password operations.
- Email normalization and length limits precede parameterized SQLite operations. Uniqueness, foreign keys, schema migrations and single-use token issuance use SQLite constraints or transactions.
- Sessions and device credentials use random 256-bit tokens and SHA-256 digests at rest. Production sessions are host-only, HttpOnly, Secure and SameSite=Lax. The cookie prefix is `__Host-`. Mutations require a matching Origin. Native exceptions use independent bearer credentials or create unauthenticated unapproved pairing requests.
- IP throttles, bounded account throttles, a ten-minute pairing expiry, single-use approval, enforced polling intervals, and hash-only pairing storage limit guessing. WebSocket handshakes validate capability or session, origin where applicable and current ownership.
- Password changes close account viewers and revoke all sessions. Session expiry and logout close affected viewers. Device revocation and account deletion discard samples and close ingest and viewer sockets. Removing permissions takes effect before socket-close handshakes finish.
- Production requires an exact HTTPS origin. Fly Proxy terminates TLS and supplies the client IP and protocol. The origin server must be reachable through a trusted proxy only. Direct deployment requires an equivalent trusted TLS integration. The database readiness endpoint exposes one boolean and is available to internal health checks.
- Helmet headers, strict script policy, DOM text rendering, a 16 KiB request/frame limit, connection caps, bounded history, heartbeat checks, slow-viewer eviction and capped request-rate caches protect the service. Device names, codes, passwords, bearer tokens and sample bodies are excluded from app logs.

## Data and recovery

The live SQLite database retains password hashes, normalized emails, session digests, pairing digests, device names, token digests, hardware inventory and last seen. Session expiry and expired pairings are cleaned periodically. Guest samples stay on the PC. Account samples stay in bounded process memory. The dashboard privacy page describes retention and deletion. Backups need separate access controls and a retention policy. Recovery of a database backup can restore historical credentials, so invalidate sessions and device tokens when recovering across a revocation boundary.

## Remaining risks

Same-user malware or a compromised allowed website can use an active credential. DPAPI protects files at rest within the current Windows account's trust boundary. One machine and one volume are a single failure domain. Traffic and authentication load beyond the measured tests require capacity testing. Long-term memory behaviour, hosted browser permissions, the proposed Linux image and untested hardware need release validation. Code signing and tested restore procedures remain release decisions.

Email is an account identifier. Verification and password recovery require an approved delivery service. A future implementation should use random single-use expiring challenge tokens with hashes at rest, uniform recovery responses, throttling, and session revocation after reset. No recovery endpoint or email sender is active.

During local infrastructure inspection a Fly credential appeared in a tool error transcript. The operator was notified to revoke the affected credential and reauthenticate before deployment. The credential is excluded from repository files.
