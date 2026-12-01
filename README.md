<p align="center"><img src="docs/images/rigmonitor.svg" alt="RigMonitor — Local clarity. Remote visibility." width="100%"></p>

<p align="center"><a href="https://rigmonitor.fly.dev">Website</a> · <a href="https://github.com/alabudaba/RigMonitor/releases">Releases</a> · <a href="THIRD-PARTY-NOTICES.md">Third-party licenses</a> · <a href="CONTRIBUTING.md">Contribute</a></p>

RigMonitor is an open-source Windows hardware monitor with a local dashboard, browser Guest Mode and account-linked remote monitoring. One self-contained x64 executable runs in the notification area; installation is optional.

**Release status:** `2.0.0-rc.4` is a local preparation candidate. Public distribution is blocked pending the documented licensing findings. The existing `v2.0.0-rc.3` tag is preserved. Do not treat a source tag as an approved binary release.

## Your PC, three ways

| Mode | How it works |
| --- | --- |
| Local dashboard | Open RigMonitor from the tray. Readings stay on your computer. |
| Guest Mode | Open the website's Guest page, run the EXE and approve the named website in Windows. That browser reads a scoped loopback session for ten minutes. No account is required. |
| Login Mode | Sign in, select **Link a computer**, run the EXE, compare the displayed code and confirm the account. Authorized telemetry can then be viewed remotely. |

CPU, GPU, memory, storage and available hardware readings appear in live charts and device details. Sensor availability depends on the machine, drivers and permissions; unsupported readings are not fabricated. Pause monitoring, revoke guest access or disconnect an account from the tray. Startup and opening a dashboard on launch are opt-in.

![RigMonitor website overview](docs/images/overview.png)

![RigMonitor remote dashboard with synthetic demonstration readings](docs/images/dashboard.png)

Screenshots use a disposable local account and synthetic readings; they contain no private telemetry. Regenerate them with `node web/scripts/screenshots.js`.

## Installation and first run

After an approved release becomes available:

1. Download **RigMonitor.exe** or the versioned Windows ZIP from [GitHub Releases](https://github.com/alabudaba/RigMonitor/releases). Obtain the corresponding source ZIP and notices from the same release.
2. Compare SHA-256 with that release's `SHA256SUMS`: `Get-FileHash .\RigMonitor.exe -Algorithm SHA256`.
3. Run the EXE on Windows x64. .NET 10 is included. The candidate is unsigned; a checksum checks bytes and does not establish publisher identity.
4. Choose **Open RigMonitor**, **Guest Mode** or **Link account / resume uploads** in its notification-area menu. For website onboarding, keep the setup tab open while downloading and running; approve browser local-network permission and the named Windows consent dialog when requested.

For an optional per-user installation, select **Install for this user**. Start with Windows is separately opt-in. The installed copy provides **Uninstall** and optional local-data removal. To update, quit the old version and run the verified replacement; repeat per-user installation if applicable. Settings and origin-bound credentials carry forward. There is no automatic updater.

**Third-party licenses and source** in the tray works offline, even when the EXE is copied by itself. The website has a keyboard-accessible [license section](https://rigmonitor.fly.dev/licenses) in the prepared source; it becomes available on production only after a separately approved deployment.

## Development

Use Windows x64, .NET 10 SDK and Node.js 26. From the repository root in PowerShell:

```powershell
npm.cmd ci --prefix web
.\scripts\publish.ps1
.\scripts\start-local.ps1
```

Open [the local website](http://127.0.0.1:3100). It binds to loopback, uses a local database under `.local`, and offers the locally verified candidate EXE. A production build defaults to `https://rigmonitor.fly.dev`; use **Settings → Advanced settings** for a development origin. Disconnect a linked account before changing its origin.

Internal project paths, protocol headers, registry keys, profile folders and mutexes retain their historical `Fieldmeter` identifiers for compatibility. They are not public product names. GitHub's file table displays historical last-commit subjects; new RigMonitor commits update rows for files they actually change without rewriting history.

## Architecture

```mermaid
flowchart LR
  H[Windows hardware] --> T[RigMonitor tray and sampler]
  T --> L[Embedded local dashboard]
  T -->|Approved loopback session| G[Guest browser]
  T -->|Authorized WebSocket| B[Fastify service]
  B --> S[(SQLite accounts and device metadata)]
  B --> R[Authenticated remote browser]
  W[Website download button] -->|Pinned redirect| GH[GitHub Release assets]
```

| Location | Responsibility |
| --- | --- |
| `RecoveredSource` | Windows app, sampler, native GPU integration, consent, DPAPI credentials, local dashboard and account client |
| `web` | Fastify backend, SQLite migrations, authentication, telemetry WebSockets and browser UI |
| `tests/Windows` | Windows regression, installation and loopback protocol checks |
| `scripts` | Candidate packaging, source collection, inventory, replacement and release verification |
| `docs` | Contracts, license evidence, corresponding-source pins and publication instructions |

The backend runs as one process with one SQLite volume. Version-pinned GitHub downloads keep executable bandwidth and EXE storage out of Fly.io. See [deployment and cost assumptions](docs/deployment.md); traffic and regional prices still affect the bill.

## Verification

```powershell
npm.cmd test --prefix web
dotnet run --project tests/Windows -c Release
npm.cmd run test:browser --prefix web
npm.cmd run test:windows --prefix web
node web/scripts/onboarding-check.js local
```

Run native/browser checks serially: they share fixed loopback ports. Edge and an interactive Windows desktop are required for the default browser/onboarding checks. Tests use isolated temporary profiles and disposable accounts. Do not point them at production. The [release preparation report](docs/RELEASE-PREPARATION.md) records actual results and remaining limitations.

## Licensing and contributions

RigMonitor's original code is [MIT licensed](LICENSE). Dependencies keep their [own licenses and copyrights](THIRD-PARTY-NOTICES.md), including MPL libraries and LGPL PawnIO modules. Backend dependencies are [audited separately](docs/backend-licenses.md). The source/relinking procedure and unresolved blockers are in [RELINKING.md](docs/RELINKING.md) and [licensing-status.json](docs/licensing-status.json).

Read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request. Report vulnerabilities through [SECURITY.md](SECURITY.md). See the [API specification](API_SPEC.md), [Guest contract](docs/guest-contract.md), [changelog](CHANGELOG.md) and [publication instructions](docs/PUBLISHING.md).
