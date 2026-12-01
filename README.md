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

The release candidate opens in the Windows tray and monitors locally. The default website is https://fieldmeter.fly.dev. Public distribution is gated. With the candidate website and binary:

- Open **Guest Mode**, leave the tab open and run the download. Allow browser local-network access if asked, then approve the named website in Windows. The same tab displays readings. Select **Reconnect** for another ten minutes of access.
- For account monitoring, sign in and download from **Your computers** or select **Link a computer**. Run the same EXE, allow linking in Windows, compare the code and approve the displayed account. The device list updates automatically. Later launches resume authorized uploads.
- **Open Fieldmeter** opens the embedded dashboard. **Settings → Open dashboard on launch** opts into opening it on ordinary launches. `/background` suppresses dashboard startup. `/open`, `/guest` and `/link` request specific actions from the current instance.
- If detection fails, retry in the setup tab or use the tray’s Guest or Link command. For a local development server, set the origin in **Settings → Advanced settings**. Existing development origins and linked credentials retain their original destination. Disconnect before changing a linked origin.
- **Pause monitoring** and Guest’s local-only choice persist across restarts. **Disconnect account** attempts server-side revocation. If offline, retry when connected or unlink from the website.
- **Install for this user** adds a Start menu shortcut. Start with Windows is opt-in. Run the installed copy to access **Uninstall** and optional removal of local data.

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

The browser test defaults to installed Edge. Install Playwright Firefox and Chromium with `node web/node_modules/playwright-core/cli.js install firefox chromium --only-shell` and select `TEST_BROWSER=firefox` or `chromium`. The real EXE check needs a desktop session, the published executable, an available port 31879, and a free loopback onboarding port. It opens the ordinary verification page, uses an isolated temporary profile and signs in through the test API. Browser checks use port 31662 and the guest listener on 47653.

Run `node web/scripts/onboarding-check.js local` to exercise both download-and-run paths with real native dialogs, an isolated profile and an in-memory service. Run fixed-port browser and native tests serially.

See [API_SPEC.md](API_SPEC.md), [guest contract](docs/guest-contract.md), [SECURITY.md](SECURITY.md), [TEST_REPORT.md](TEST_REPORT.md), [deployment](docs/deployment.md), [release notes](CHANGELOG.md) and [release checklist](TASKS.md).
