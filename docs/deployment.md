# RigMonitor hosting and deployment

Production website: https://rigmonitor.fly.dev. This preparation does not deploy or create resources. Preserve the existing application's SQLite volume and data. Historical `fieldmeter_data`, `/data/fieldmeter.db` and container entrypoint identifiers remain compatible; do not rename them as a branding exercise.

## Budget below $5/month

Use the existing single shared CPU / 512 MB machine, 1 GB SQLite volume and shared IPv4. No paid resources, managed database, Redis, dedicated address or signing service are added. Keep the current memory allocation until load measurements justify changing it. Auto-stopping a telemetry service can interrupt ingestion and viewers; it is not enabled here.

Fly's published lowest-region 30-day base price for 512 MB is $3.69, a 1 GB volume is $0.15, and Europe/North America internet egress is $0.02/GB. Frankfurt's regional compute price must be checked in the pricing calculator before an approved deployment. Using the earlier regional compute estimate of $4.26 yields $4.41 for compute plus volume, or $4.61 with 10 GB of EU/NA egress. This is a planning estimate, not a spending cap; taxes, 31-day months, other destinations, backup usage and account-level usage can exceed it. No account credits or free allowances are assumed.

The approximately 66 MB EXE previously passed through Fly for every download. Redirecting to GitHub removes that executable egress and the binary from the production image. It does not reduce the machine/volume bill. GitHub documents no release bandwidth limit and a 2 GiB limit per asset. Sources: https://docs.fly.io/about/pricing and https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases (checked 2026-12-01).

## Download handover

`/download` and its existing buttons remain stable. Production requires `DOWNLOAD_MODE=github`, `ENABLE_DOWNLOADS=true`, an approved clean manifest, and a matching locally generated `github-verification.json` receipt. A 302 redirect uses one exact allowlisted repository/tag/filename; request query strings cannot choose a destination. No server-side binary proxying occurs. `/download/manifest.json` exposes the approved version and SHA-256 with no-store caching.

Until a public release passes the read-only verification script, keep `ENABLE_DOWNLOADS=false` (the prepared Docker and Fly defaults). Local development can hash and serve the local EXE for onboarding tests. Production rejects local-download mode. GitHub unavailability causes a failed download rather than a switch to an untrusted executable host.

The Dockerfile copies JSON release metadata and license documents, not an executable. It retains upstream Node, Debian and native dependency notices. Docker image validation remains unexecuted if Docker is unavailable; see the report.

## Future approved deployment

After completing docs/PUBLISHING.md, copy the verified manifest and receipt into `release/`, then build the Docker image against a disposable database. Test HTTPS, WSS and both download routes. Preserve the existing volume and verify the actual Fly application name and PUBLIC_ORIGIN configuration before issuing any deploy command. Deployment requires a separate owner instruction. No deployment command was executed during preparation.

The client has no automatic updater. Never replace old GitHub assets in place: retain the matching executable, sources, notices and checksums for each historical version.
