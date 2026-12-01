# Hosting and deployment

Production: https://rigmonitor.fly.dev.

## Configuration

The Fly.io configuration uses one shared-cpu-1x machine with 512 MB RAM in Frankfurt, a persistent 1 GB SQLite volume and HTTPS. Keep the existing volume mounted at /data and the historical database filename /data/fieldmeter.db. Set PUBLIC_ORIGIN to the exact production HTTPS origin. Preserve the existing data and secrets.

The hosting target is below $5/month. Actual compute, storage, egress and taxes vary; the target is not a spending cap.

## Downloads

The website and GitHub Releases are independent distribution locations.

- The Docker image contains release/RigMonitor.exe and release/manifest.json. The executable is verified against its SHA-256 and size during the image build and application startup.
- With ENABLE_DOWNLOADS=true, /download streams the packaged executable directly. /download/manifest.json exposes its manifest. The website does not redirect downloads to GitHub or require the GitHub API.
- GitHub Releases hosts its own copy of the approved executable and corresponding release assets.

Use only approved release bytes and matching metadata. A source checkout does not contain the executable; prepare it locally before building the deployment image.

## Deployment checks

Follow [PUBLISHING.md](PUBLISHING.md) before distributing a new version. Verify the Linux image, native dependencies, health endpoint, HTTPS, WebSocket telemetry and direct download checksum with an isolated test database. Preserve the production SQLite volume and verify the app name before deployment.

Deploy only with owner approval. Verify public health and the downloaded bytes afterwards. Never overwrite historical GitHub release assets or move release tags.
