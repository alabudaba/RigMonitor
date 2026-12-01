# Fieldmeter release checklist

- [x] Preserve the clean baseline at `276a854`, the top-level recovered EXE and the recovery archive.
- [x] Verify authentication, schema migration, device pairing, owner isolation, telemetry, disconnect and revocation using disposable databases.
- [x] Implement tray-first startup, persistent settings, single-instance dispatch, automatic Guest and account setup, and per-user uninstall.
- [x] Exercise the shared EXE and proposed website integration with real Windows readings. Record deployed and browser-only preview results separately in TEST_REPORT.md.
- [x] Review dependencies, local and remote trust boundaries, measure process resources and verify the unsigned candidate manifest.
- [ ] Review the candidate changes with the frontend owner, then approve committing and pushing the source, docs, tests and manifest to the existing private repository.
- [ ] Approve deployment of the website integration on the existing Fly app. Keep public downloads disabled for this validation.
- [ ] Test the updated live pages without browser substitutions, including the browser's permission prompt on a clean Windows desktop and remote viewing from a physical phone on cellular data.
- [ ] Complete broader hardware and endurance testing, a clean Windows user installation rehearsal and the publisher-signing decision. Review the optional trusted-LAN features and existing volume recovery procedure.
- [ ] Obtain separate public distribution approval and verify the bytes delivered by the public download URL.
