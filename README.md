# RigMonitor

[Website](https://rigmonitor.fly.dev) · [Downloads](https://github.com/alabudaba/RigMonitor/releases) · [MIT License](LICENSE)

RigMonitor is an open-source Windows hardware monitor for viewing CPU, GPU, memory, storage and available sensor readings locally or remotely.

![RigMonitor website](docs/images/overview.png)

## Features

- Live hardware statistics and interactive charts.
- **Local dashboard:** view readings on your computer.
- **Guest Mode:** monitor through a browser without creating an account; telemetry stays local.
- **Login Mode:** securely link a computer to an account and view its telemetry remotely.
- System tray operation, optional installation and opt-in startup.

Available sensors depend on hardware, drivers and permissions.

## Getting started

RigMonitor runs on Windows x64 and includes the .NET runtime. Download a published version from the [website](https://rigmonitor.fly.dev) or [GitHub Releases](https://github.com/alabudaba/RigMonitor/releases). The website serves its own verified executable; GitHub hosts a separate copy.

Run the executable and choose a monitoring mode from the tray menu. Compare its SHA-256 with the corresponding published manifest or checksum file where available. A checksum does not establish publisher identity.

**Release status:** RC4 source is available for development. Binary distribution remains pending licensing review and final release verification. See [release status](docs/licensing-status.json).

## Build from source

Requirements: Windows x64, .NET 10 SDK, Node.js 26 and Git.

From a fresh checkout, run in PowerShell:

```powershell
npm.cmd ci --prefix web
.\scripts\publish.ps1
.\scripts\start-local.ps1
```

Open http://127.0.0.1:3100. The development server uses an isolated local database. Use a fresh output directory when rebuilding versioned packages.

## Project structure

| Directory | Contents |
| --- | --- |
| `RecoveredSource/` | Windows application and hardware monitoring |
| `web/` | Website, API, authentication and telemetry |
| `scripts/` | Build and release tools |
| `tests/` | Windows regression tests |
| `docs/` | Developer documentation and license notices |

## Development and licensing

- [API specification](API_SPEC.md) · [Deployment](docs/deployment.md) · [Release process](docs/PUBLISHING.md)
- [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Changelog](CHANGELOG.md)

RigMonitor's original code is MIT licensed. Dependencies retain their own [licenses and notices](THIRD-PARTY-NOTICES.md). See [source and relinking instructions](docs/RELINKING.md) for third-party components.
