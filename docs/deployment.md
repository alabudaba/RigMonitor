# Deployment and public release

The local candidate runs on one Fastify process and one persistent SQLite database. Hosting and public distribution need the owner's separate explicit approvals. The org's billing dashboard showed **$1.00 starter credit available**, $0.00 used, expiring **7 December 2026**. Purchased credit and upcoming invoice both showed $0.00 on 30 November. Recheck the billing dashboard before creating resources.

## Estimated cost

The proposed Frankfurt machine uses one shared CPU and 512 MB, online continuously. One-device measurements are in TEST_REPORT.md. Budget for concurrent Argon2 operations, SQLite, V8, viewer buffers and history above the measured baseline. One volume offers no standby replica.

| 30-day assumption | Estimated USD |
| --- | ---: |
| shared-cpu-1x, 512 MB, Frankfurt (base $3.69 × regional factor about 1.154) | 4.26 |
| 1 GB SQLite volume, continuously provisioned | 0.15 |
| 10 GB outbound to Europe or North America | 0.20 |
| **Typical gross total for this example** | **4.61** |

The estimate is before taxes, credits and plan allowances. Public ingress is free. Extra EU/NA egress costs $0.02/GB, and a 31-day month has more compute hours. A 64 MB download to 100 users is roughly 6.4 GB. Variable viewer traffic, cross-region routing, backups beyond the included snapshot allowance and other destinations can change the bill. Use shared IPv4. No dedicated address, managed database, Redis, domain purchase or paid signing is included. The starter credit cannot cover a full month. [Fly pricing and regional selector](https://fly.io/pricing/) · [Resource pricing](https://fly.io/docs/about/pricing/)

## Release steps after approval

1. Revoke the Fly credential identified in SECURITY.md, authenticate with a fresh session and verify the personal organization, balance and approved maximum spend. Confirm the final app name and resulting `https://<name>.fly.dev` origin.
2. Publish with the approved website origin embedded. Run the Windows and website suites against that candidate. Sign before hashing if signing was approved. The manifest must describe the final distributed bytes. The included publishing script emits an unsigned candidate. Microsoft Artifact Signing starts at $9.99/month and requires identity verification. A CA-issued signing certificate is another option. Publisher reputation can still affect first downloads. [Microsoft signing guidance](https://learn.microsoft.com/windows/apps/package-and-deploy/smartscreen-reputation)
3. On a Docker-capable machine, build from the repository root with `docker build -t fieldmeter:rc .`. The allowlisted context includes only server assets and the verified candidate. The build checks its checksum. The entrypoint sets permissions on the mounted database directory and starts Node as the unprivileged node user. Test the Linux container with a disposable volume and the exact Fly configuration before exposing production traffic.
4. After cost approval, use `fly apps create <name> --org personal`, then `fly volumes create fieldmeter_data --app <name> --region fra --size 1`. Set `PUBLIC_ORIGIN=https://<name>.fly.dev` in the app environment, e.g. `fly secrets set --stage --app <name> PUBLIC_ORIGIN=https://<name>.fly.dev`. The origin is public configuration. No static auth/session signing secret is required. Put any future mail provider secret in Fly secrets, separately from source.
5. Keep `ENABLE_DOWNLOADS=false` until public binary distribution is explicitly approved. After approval change the setting to true. Use `fly deploy --app <name> --config fly.toml --ha=false`, verify exactly one running machine and volume in `fra`, HTTPS redirection, `/healthz`, browser security headers, WSS and graceful restart. Autostop is off.
6. Check download hash and size from the public URL against the release manifest. From Chrome and Edge on Windows, visit Guest Mode, download, run and approve the site. Inspect browser networking for loopback-only sample traffic. Deny local access once and verify the fallback. Revoke the grant and verify disconnection.
7. Create disposable production accounts. Link a PC, approve its code and view it from a physical phone on a different network. Compare timestamps, CPU, memory and sensor availability. Disconnect and reconnect its network, restart the app and server, then unlink the PC while viewing. A second account must receive no device data. Delete the disposable accounts afterwards.
8. Before release, rehearse restore from a volume snapshot to an isolated environment with restricted access. Check migrations and invalidate restored sessions/device tokens when needed. Roll back client/server changes together while preserving the volume. Never replace a production database with the development copy.

The template passed `fly config validate --strict`. The Linux entrypoint passed shell syntax validation. A local Linux container runtime was unavailable on this Windows host. Production deployment, physical second-device tests and snapshot restore are pending.
