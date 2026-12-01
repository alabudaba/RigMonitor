# RigMonitor API v1

The configured origin is a complete scheme, host and optional port. HTTP development is explicitly enabled on IPv4 loopback. Cloud traffic uses HTTPS and WSS. Browser mutations require an exact Origin match. The desktop can omit Origin on link start, poll and device disconnect. JSON responses to account APIs are marked no-store. Errors use an HTTP status and an `error` string.

## Account and device endpoints

| Method and route | Request or credential | Result |
| --- | --- | --- |
| GET /healthz | None | SQLite readiness |
| POST /api/signup | email, password (12–128 characters) | 201 |
| POST /api/login | email, password | Session cookie, 30-day expiry |
| GET /api/me | Session | id, normalized email |
| POST /api/logout | Session cookie | Revoke current session |
| POST /api/account/password | Session, currentPassword, newPassword | Revoke all account sessions |
| DELETE /api/account | Session, currentPassword | Delete account and associated rows |
| POST /api/link/start | Native client | version=1, deviceCode, userCode, verifyUrl, expiresIn=600, interval=3 seconds |
| POST /api/link/approve or /api/link/deny | Session, userCode, optional name | Decide once |
| POST /api/link/poll | deviceCode | pending, denied, expired, or linked with deviceId and deviceToken |
| GET /api/devices | Session | Owned id, name, last_seen (Unix ms or null), online |
| GET /api/devices/:id | Owner session | Same snapshot as the viewer WebSocket |
| PATCH /api/devices/:id | Owner session, name (1–64 characters) | Rename |
| DELETE /api/devices/:id | Owner session | Revoke token and remove readings and device |
| POST /api/device/disconnect | Device bearer token | Revoke this device |
| GET /download | Distribution enabled | Verified build artifact packaged separately from source |

A pairing request carries independent random codes. Show the short code in the tray and verification page. Keep the long one confined to the client. Compare the displayed code and explicitly approve within ten minutes. A second poll within three seconds returns 429. A transaction consumes a decision on delivery. Losing the successful poll response requires a new link request. An account can remove the unclaimed device from its list.

## Browser onboarding

Browser setup uses the loopback listener on port 47653. For `guest`, `link` or `resume`, POST `/v1/onboarding/{mode}/challenge`, then POST its 30-second challenge as a bearer to `/v1/onboarding/{mode}/claim`. Both endpoints check literal Host and exact configured Origin and support scoped CORS preflight. Credentials travel in headers and response bodies. The guest claim returns a single-use grant after Windows consent. The link claim requires native approval for a new computer and returns only the short comparison code. The app retains the device code and polls the ordinary pairing service. The signed-in browser confirms the displayed account. Updated browsers send `X-Fieldmeter-Account` with their pairing decision, and the service rejects a changed session identity.

For an existing link, the response contains the linked device ID and suspension state. The browser checks its owned devices before offering resume. Resume requires the matching ID in `X-Fieldmeter-Device` and Windows confirmation. User cancellation or an overlapping operation returns 409. A used, expired or wrong-mode challenge returns 401. See the [Guest contract](docs/guest-contract.md).

## Ingest

Connect `/ingest` with `Authorization: Bearer <deviceToken>` in the WebSocket handshake. Browser-origin upgrades are rejected. Send UTF-8 JSON text frames, at most 16 KiB per frame. A device may have one active connection. Invalid samples close with 1008. A second active connection or capacity limit can close with 1013. A revoked token fails subsequent handshakes with HTTP 401.

The authoritative field allowlist and bounds live in [protocol.js](web/protocol.js). A real client sends an inventory frame when inventory is ready and sends samples approximately every 1.5 seconds. Null means unavailable. Arrays can be empty.

| Frame or fields | Representation |
| --- | --- |
| Inventory | `{version:1,type:"inventory",inventory:{cpu,graphics,board,bios,os,memorySpeedMTs,disks}}` |
| Sample envelope | version=1, type=sample, ts in Unix milliseconds, increasing within the connection and within 15 seconds of server time |
| CPU | cpu utilization percentage, cores logical processor percentages, cpuMHz, cpuC, cpuW |
| Memory | load percentage, used and total bytes |
| gpus | name, load percentage, tempC, clockMHz, powerW, vramMiB, vramTotalMiB |
| volumes | letter, size and free bytes |
| drives | numeric index, Windows health classification, tempC |
| Activity | readBps, writeBps, rxBps, txBps in bytes per second, uptimeS in seconds, fansRpm |

The server accepts samples at least 750 ms apart. It sends standard ping frames, checks liveness every ten seconds, and closes sources silent for over fifteen seconds at the next check. Source timestamps, maximum frame size, array sizes and numeric bounds are checked before publication. Clients reconnect with exponential backoff and jitter, capped at approximately one minute.

## View

Upgrade `/view/:id` using the session cookie. The Origin and current ownership must match. The first text frame has type `snapshot` with version, id, name, online, last_seen, inventory, latest and history. Then receive sample frames, `inventory` frames or `status` frames containing online. Viewer application messages are rejected. The browser responds to transport pings. Session expiry, logout, account deletion and unlink terminate the applicable viewers.

History is bounded to 120 seconds, 160 samples and 192 KiB of encoded sample data per device. The latest sample has a bounded in-memory cache. A restart clears history and marks devices offline until reconnect. Last seen and inventory are durable. For the separate local API, see the [guest contract](docs/guest-contract.md).
