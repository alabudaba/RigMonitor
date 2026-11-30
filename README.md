# Fieldmeter

Real-time PC hardware monitoring platform.

Fieldmeter runs in the Windows notification area. Open its embedded dashboard for local monitoring, approve Guest Mode to show the same PC in a website, or link an account to see the computer remotely. The same x64 executable supports all three flows.

## Run locally

Use Node 26 LTS and the .NET 10 SDK on Windows x64 for development. The published Windows executable includes its runtime. From the repository root in PowerShell:

```powershell
npm.cmd ci --prefix web
.\scripts\publish.ps1
.\scripts\start-local.ps1
```

Open [the local website](http://127.0.0.1:3100). The development script binds to IPv4 loopback, stores accounts under `.local`, and enables the local release download. The old prototype database under `web/data` is separate. To migrate an existing database, stop its writer, take a SQLite online backup and start the new backend with `DATABASE_PATH` pointing at the copy. Migration runs once inside a transaction.

Run `release\Fieldmeter.exe`. For a local build, enter `http://127.0.0.1:3100` in tray **Settings**. A production build can embed the approved HTTPS origin with `scripts/publish.ps1 -WebsiteOrigin <origin>`. The original top-level executable and the recovery archive are excluded from release packaging.

- **Guest Mode** asks permission in the tray and opens a short-lived local viewing session in the browser. The tray's **Open Fieldmeter** action opens the embedded fallback.
- **Link account / resume uploads** opens the verification page. Sign in, compare the code and approve the computer. Open **Computers** on any supported browser signed in to the same account.
- **Disconnect account** revokes the token at the server. If the service is unavailable, uploads stop locally and the tray reports the failure. Retry disconnect when online or unlink from the account's device list.
- **Pause monitoring** suspends collection and uploads. **Install for this user** enables the optional Start menu shortcut and the installed app's sign-in startup switch.

## Source and verification

| Location | Contents |
| --- | --- |
| `RecoveredSource` | Windows tray, sampler, loopback bridge, DPAPI credentials, cloud client and recovered embedded dashboard |
| `web` | Fastify service, SQL migrations, validation, authentication, WebSockets and plain browser UI |
| `tests/Windows` | Native guest protocol checks and real-sensor browser fixture |
| `web/test`, `web/scripts` | Backend integration suite, simulated device, real EXE and browser tests |
| `scripts` | Windows publishing, local startup and container entrypoint |

```powershell
npm.cmd test --prefix web
dotnet run --project tests/Windows -c Release
npm.cmd run test:browser --prefix web
npm.cmd run test:windows --prefix web
```

The browser test defaults to installed Edge. Install Playwright Firefox and Chromium with `node web/node_modules/playwright-core/cli.js install firefox chromium --only-shell` and select `TEST_BROWSER=firefox` or `chromium`. The real EXE check needs a desktop session, the published executable, an available port 31879, and no other active Fieldmeter instance. It opens the ordinary verification page, uses an isolated temporary profile and signs in through the test API. Browser checks use port 31662 and the guest listener on 47653.

See [API_SPEC.md](API_SPEC.md), [guest contract](docs/guest-contract.md), [SECURITY.md](SECURITY.md), [TEST_REPORT.md](TEST_REPORT.md), [deployment](docs/deployment.md), [release notes](CHANGELOG.md) and [release checklist](TASKS.md).
