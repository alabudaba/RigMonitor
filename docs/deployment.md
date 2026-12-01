# RigMonitor deployment and public release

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

## Existing production service

The existing app is `fieldmeter` in `fra`, with one machine and the `fieldmeter_data` volume mounted at `/data`. Use the existing app, volume and database for an approved update. The public origin is https://rigmonitor.fly.dev. The amount shown in the usage dashboard is a threshold, and variable charges can exceed it.

## Review and deployment

1. Review the candidate source and test report, reconcile the narrow JavaScript changes with any concurrent frontend redesign, and commit and push only after approval. The release EXE is a separately retained artifact. The source repository tracks its manifest.
2. Package from the repository root using the existing Dockerfile, the exact EXE and matching manifest. Verify the image with a disposable database. Preserve the existing Fly configuration and keep `ENABLE_DOWNLOADS=false`.
3. After deployment approval, update the existing `fieldmeter` app using `fly deploy --app fieldmeter --config fly.toml --ha=false`. Verify the existing volume mount, one running machine, HTTPS health, WSS, and HTTP 403 on both download routes. Use the private candidate binary to repeat the same-tab tests in an unmodified browser.
4. On a physical phone, disable Wi-Fi, sign in to the disposable test account, open its PC, and check changing timestamps. Pause and resume at the PC, confirm remote status changes, then unlink and check that live readings stop. Delete the disposable account.
5. Public binary distribution requires separate approval. After approval, serve the verified artifact and confirm the downloaded bytes match the manifest. Rehearse recovery on an isolated copy before any production restore.

## Manual updates

Compare `version` in an approved release manifest with the installed product version. The download gate also covers `/download/manifest.json`. When a newer approved RC is available, announce it on the release page. The client currently performs no background update checks. Obtain the EXE through the approved HTTPS distribution channel, compare filename, byte count and SHA-256, quit the running version, and launch the replacement. For a per-user installation, choose **Install for this user** again. Existing settings and origin-bound DPAPI credentials carry forward. The Windows app identifies an already-running different release and asks the user to quit it.

SHA-256 detects changed bytes. Publisher authentication requires a separately authenticated signature. The current EXE is unsigned. Any future automatic updater needs authenticated release metadata, publisher verification, rollback protection and a tested recovery strategy before automatic installation. Both RCs use telemetry protocol v1 and the existing device-code flow; check compatibility and the documented fallback before changing the server contract.
