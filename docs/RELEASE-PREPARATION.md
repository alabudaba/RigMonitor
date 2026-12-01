# RigMonitor release preparation report

Prepared locally on 2026-12-01. No production deployment, GitHub release, tag creation, tag rewrite, paid resource, remote database access or source push was performed. The original MIT LICENSE is unchanged. The working tree is intentionally uncommitted for review.

## Outcome and release identity

Local candidate: **2.0.0-rc.4**. The remote `v2.0.0-rc.3` and `v3` tags already point to `48be5743e6774a5926ba01d1d88bbc2886caac7c`; neither was moved. Changes therefore use a fresh candidate version. The generated manifest records the base source revision, `sourceDirty: true` and `distributionReady: false`. This is not a clean tagged public-release build.

The complete local candidate package is under `release/`: standalone RigMonitor.exe, versioned Windows ZIP, corresponding-source ZIP, manifest.json, desktop-inventory.json, LICENSE, THIRD-PARTY-NOTICES.md, RELEASE-NOTES.md, external docs/licenses and SHA256SUMS. The manifest and SHA256SUMS contain the actual hashes; do not copy a checksum from an earlier intermediate build. Artifacts from intermediate checks remain ignored under artifacts/. The rc.3 EXE used as the baseline is preserved there.

## Third-party licensing

All twelve original documents were read and preserved byte-for-byte. `scripts/audit-third-party.js` checks their captured SHA-256 values and records the findings in docs/third-party-audit.json. Git attributes now prevent line-ending conversion of original notices. Additional Windows Forms, WPF and System.Management notices were added alongside the originals.

The direct bundle inspector decompresses and hashes **403 distributed bundle entries** and inventories their version/copyright metadata. It finds the managed dependency DLLs, self-contained .NET/ASP.NET/WindowsDesktop 10.0.15 runtime, both native Mono helpers and twelve embedded PawnIO module resources. It distinguishes restored-only NuGet packages and build tooling from actual shipped files. In particular, the restored System.IO.FileSystem.AccessControl 5.0.0 is replaced by the runtime's 10.0.15 assembly. The telemetry hardware library remains the original unmodified LibreHardwareMonitorLib 0.9.6 binary.

The four MPL library source revisions come from their NuGet metadata and assembly informational versions. HidSharp 2.6.4 source is pinned to its matching upstream tag. PawnIO required binary-level verification: LibreHardwareMonitor's README incorrectly says 0.1.6; **all twelve bundled modules match official PawnIO.Modules 0.2.2**, at `e12a858d952461ee2e919897cacbff7f905fe370`. Source collection includes pinned and checksum-verified MPL, HidSharp and PawnIO archives, including Pawn headers, compiler packages and upstream build instructions. Each package's source inventory records origin, revision, size and SHA-256.

Mono.Posix.NETStandard **1.0.0** metadata points to Microsoft's redirect, which resolves to Mono's aggregate LICENSE. Managed Mono.Posix source carries MIT permission headers; the aggregate license also identifies BSD portions. GPL references in that aggregate document are not grounds to label the whole runtime GPL. Exact native-helper provenance is still unresolved; an old generic Mono snapshot is not asserted as their exact source.

The single EXE embeds all desktop notices, source links and replacement information. Its offline viewer was tested against every embedded document, including long notices without truncation. Copying/installing the EXE retains them. The website's `/licenses` uses standard headings, details/summary controls and plain-text document links, works without JavaScript, escapes document content and allowlists paths.

### Publication blockers

1. Confirm the source/build provenance and file-level licenses of both Mono 1.0.0 native helper payloads, or implement and test a suitable dependency strategy.
2. Demonstrate a recipient-usable route for rebuilding, replacing/rebundling **and running** modified PawnIO modules with an appropriate driver. Source is supplied and DLL replacement/rebundling is verified, but unsigned module compilation alone does not prove execution with the signed-module driver. Do not claim LGPL replacement verification is complete.
3. The backend's `@epic-web/invariant` 1.0.0 declares MIT and names its author, but supplies no full license/copyright file; its upstream README's LICENSE link is absent. Obtain authoritative terms/attribution. The audit records this explicitly and returns a nonzero status.

`docs/licensing-status.json` intentionally blocks final distribution. The source package and notices are preparation artifacts, not a legal-compliance certification. Preserve every upstream notice and supply corresponding sources from the same release location when publication is authorized.

### Separate backend audit

The lockfile inventory contains **101 production npm packages**: 81 MIT, 9 ISC, 6 BlueOak-1.0.0, 4 BSD-3-Clause and 1 BSD-2-Clause declarations. `docs/backend-inventory.json` records exact versions, tarballs, integrity, repository locations and notice hashes. `docs/backend-licenses.md` retains package/native license texts separately from desktop notices. SQLite 3.54.1's native version was checked against its vendored source; its public-domain notice is retained. Argon2's vendored license is included. Node/Debian notices remain in their image; a full container/OS verification requires an available Docker runtime.

`npm audit --omit=dev` reported **zero known production vulnerabilities** at the time of the check. This does not establish the absence of unknown vulnerabilities or resolve licensing blockers.

## Backend integration checks

`npm test --prefix web`: **13 passed, 0 failed**. Covers authentication, CSRF, secure-cookie/origin enforcement, throttling, code expiry/single use/account binding, ownership, revocation, telemetry bounds, WebSocket history and restart behavior. Added checks cover malformed manifests, untrusted executable URLs, pinned redirects, ignored redirect query parameters, GET/HEAD, download gate, missing/stale verification receipts, local checksum mismatch, JS-free license access and path traversal rejection.

## Windows regression checks

`dotnet run --project tests/Windows -c Release`: **passed**. Covers installation/reinstallation, shortcut/startup ownership, unrelated-file preservation, profile cleanup, running-image retirement, exact Host/Origin validation, preflight, grant expiry/single use, real samples, pause and revocation.

`dotnet run --project tests/Windows -c Release -- --licenses-check`: **passed**. Opens the actual offline license viewer on an STA thread, selects every document and compares the displayed text with the full embedded source text. Includes long Mono/runtime notices.

The replacement script was exercised with a harmless marker appended to a copy of the original hardware library. Inspection confirmed the supplied replacement's SHA-256 was exactly the library bundled in the resulting EXE. Production builds retain the original hardware DLL; this test is not a modified Pawn module execution test.

## Browser, Guest Mode and Login Mode checks

`npm run test:browser --prefix web`: **passed with Edge 157.0.4341.42**. Exercises mobile signup/login, account confirmation, simulated live device, desktop settings/logout, real Guest readings and Guest network isolation. Existing selectors were updated for the current password-toggle control and multiple chart/value elements; telemetry code was not changed.

`npm run test:windows --prefix web`: **passed**. The real EXE linked, sampled, survived backend restart, and removed revoked DPAPI credentials. Its 137-second observed linked run retained bounded history, used about 2.17% of one CPU core, moved from about 199 to 203 MiB working set, and sent about 545 payload bytes/second. This short machine-specific run is not a load test or hosting capacity guarantee.

`node web/scripts/onboarding-check.js github-fixture`: **passed**. The exact pinned GitHub URL is intercepted only inside the test browser and serves the real local EXE. No public release is contacted or created. Tests verify downloaded SHA-256, one-tab automatic Guest/Login onboarding, native consent, zero Guest account API requests/uploads, account isolation, logout/login continuity, restart, persistent Guest suspension, resume of the same device and active credential revocation. Both disposable accounts were deleted. Initial loopback connection-refused messages are expected while waiting for the user-launched app to start.

## Download integrity and distribution checks

The package build hashes the actual EXE, inspects its compressed bundle and generates checksums for release assets. Source archive selection uses a source/document allowlist and rejects database, credential, log and build-output paths. Screenshots use synthetic readings and disposable local accounts and were visually inspected.

Production's download route redirects only to the manifest's exact `https://github.com/alabudaba/RigMonitor/releases/download/<version-tag>/RigMonitor.exe`; production local-file serving is rejected. Download buttons and onboarding callbacks remain in place. GitHub mode starts without any EXE in the server filesystem and requires a matching trusted verification receipt. The receipt is a deployment artifact, not a publisher signature.

The final-build guard was tested: dirty source was rejected. The read-only GitHub verifier refused this unapproved candidate before any network request. Verification of real public GitHub asset bytes is deliberately deferred until an authorized release exists. Docker build/run validation is unexecuted because Docker is unavailable. No unsupported success claim is made for either check.

## Hosting and privacy

Docker no longer copies the EXE. It copies release JSON metadata and license documents. Fly/Docker defaults keep public downloads disabled until a verified public release is available. One existing 512 MB machine and the existing SQLite volume are retained. No telemetry schema, hardware sensors, sampling cadence, password parameters or guest consent requirements were changed.

GitHub removes executable egress from Fly; it does not reduce fixed compute/volume charges. The earlier Frankfurt estimate remains about $4.41 for compute plus 1 GB volume and about $4.61 with 10 GB EU/NA egress. Regional pricing, tax and usage can exceed $5; this is not a hard cap. No account credit or new resource was used. See docs/deployment.md for current primary pricing references and assumptions.

## Changed files

| Area | Files and purpose |
| --- | --- |
| Branding and compatibility | README.md, API_SPEC.md, CHANGELOG.md, SECURITY.md, TASKS.md, CONTRIBUTING.md; visible strings in RecoveredSource/Desk.cs, Program.cs, Installation.cs and web/public/app.js. Product metadata and new Start menu shortcut display RigMonitor; owned legacy shortcut migration and legacy product recognition preserve existing installations. Profile paths, protocol headers, registry keys, mutexes, project paths and volume identifiers retain compatibility names. |
| Desktop licensing | RecoveredSource/Legal.cs and Fieldmeter.csproj embed notices and source information; docs/third-party preserves the original 12 documents plus extra runtime notices. |
| Evidence and corresponding source | THIRD-PARTY-NOTICES.md, docs/RELINKING.md, source-lock.json, licensing-status.json, third-party-audit.json, backend-inventory.json, backend-licenses.md and backend-supplemental/. |
| Packaging and verification | scripts/publish.ps1, collect-sources.ps1, relink.ps1, audit-third-party.js, audit-backend-licenses.js, verify-github-release.js and ReleaseInspector/; release/manifest.json; docs/releases/2.0.0-rc.4.md and PUBLISHING.md. |
| Download hosting | web/releases.js and server.js; Dockerfile, .dockerignore and fly.toml; production defaults to verified GitHub downloads and a closed distribution gate. |
| Website licenses | web/licenses.js, public/index.html and style.css add the accessible offline-document section and footer link. |
| Presentation | docs/images/rigmonitor.svg, overview.png, dashboard.png, licenses.png and web/scripts/screenshots.js; new synthetic screenshots and existing brand artwork. |
| Checks | web/test/releases.test.js, web/package.json and package-lock.json, web/scripts/browser-check.js and onboarding-check.js, tests/Windows/LicenseChecks.cs, Program.cs and Fieldmeter.WindowsChecks.csproj. |
| Preservation | .gitattributes disables normalization of original notice files; .gitignore excludes diagnostic dumps, event traces and coverage artifacts. docs/deployment.md removes obsolete public branding and account billing details. |

## Exact publication procedure

Follow docs/PUBLISHING.md after resolving all blockers: review/commit the source, create a fresh version tag on that exact clean commit, build with `-RequireTaggedSource` into a fresh directory, verify all bytes, upload all assets to a draft without clobbering, and publish only with owner authorization. Then run the read-only GitHub verifier, copy its manifest/receipt into release/, and separately review an EXE-free deployment. A later website-metadata commit must not move the binary's original source tag.

The marked Fieldmeter text in GitHub's file table is a historical last-commit subject. Normal RigMonitor commits update the changed rows after a push. History and tags were preserved; no meaningless changes or history rewrite were used to hide historical subjects.
