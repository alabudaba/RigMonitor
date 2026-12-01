# Security architecture

## Trust boundaries

The account service, read-only loopback guest API and recovered local dashboard use independent listeners and credentials. The cloud client constructs telemetry from an allowlist. The public site has no shutdown, process execution, LAN-pairing, filesystem or folder-listing routes. Guest approval suspends the cloud transport. Native HTTP calls carrying credentials disable redirects. Windows stores the linked device ID, origin and bearer together using CurrentUser DPAPI.

The embedded dashboard retains the existing trusted-LAN feature. A user explicitly enables a private-IPv4 TLS listener, compares its self-signed certificate fingerprint and pairs with a short-lived, attempt-limited code. Power and folder access require separate local actions. An approved phone can use those controls. Folder listing checks directories, reparse points, path components, selection version and authorization. The fixed Windows shutdown executable takes a fixed argument selected by the local feature. It is never called by the public interfaces. No sensor drivers are installed. Existing optional LibreHardwareMonitor WMI data are read at the current user's permission level.

## Onboarding and legacy surfaces

An idle loopback listener accepts setup requests only from the configured website origin. Neither a challenge nor a browser session authorizes sampling before native consent. Guest grants, session bearers and pairing device codes use separate lifetimes and scopes. The Guest document's connection policy allows only loopback. The link and device-list pages additionally allow the fixed IPv4 loopback endpoint. The credential exchange does not rely on an EXE filename, download URL, referrer, cookies on localhost or a custom URI scheme. Browser local-network permission is separate from Windows consent.

A local process can bind an unused port or forge an Origin header. Users should compare the browser code against Fieldmeter's Windows notification before approving an account. A server-side check binds approval to the account displayed by the candidate website. Native consent also gates requests initiated by other programs on the same machine. No equivalent authentication of the binary's publisher is available for the unsigned candidate.

The optional LAN server accepts a private-network TLS connection after the user starts sharing. Certificate fingerprint verification, separate folder selection and deliberate power enablement remain important. Directory metadata, large-directory enumeration and a paired phone's ability to request power operations carry more risk than public telemetry. Keep these features opt-in and review whether to ship them in the first public build. Removing them requires a separate product decision.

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

During local infrastructure inspection a Fly credential appeared in a tool error transcript. The operator reports logging out and authenticating again. Server-side invalidation of the earlier credential has not been independently verified. The credential is excluded from repository files.
