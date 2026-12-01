# Publishing RigMonitor after owner approval

These are future instructions. Do not run publication or deployment commands during local preparation. GitHub CLI (`gh`) is required for the commands below and is not installed in this preparation environment. The GitHub Releases UI is an alternative for uploading assets after the same checks.

## Resolve licensing first

Review THIRD-PARTY-NOTICES.md, docs/RELINKING.md, docs/third-party-audit.json and docs/licensing-status.json. Confirm the native Mono helper source/license provenance and demonstrate that recipients can build, replace/rebundle and run modified PawnIO modules with an appropriate driver. Obtain any missing permission or change the dependency strategy with regression testing. Audit again. Only after evidence resolves every blocker may licensing-status.json set distributionReady to true with an empty blockers list. Never treat this flag as a substitute for evidence.

## Commit and tag the actual source

1. Review `git diff` and `git status`. Select only project source/doc changes, preserving the original MIT LICENSE and all third-party notices. Do not add artifacts, databases or private files. Complete all README test commands. Commit with a RigMonitor subject, for example `Prepare RigMonitor rc.4 distribution and license notices`. Do not amend or rebase old branding commits.
2. Refresh remote tag information with `git fetch origin --tags` (without force). This preparation found both `v2.0.0-rc.3` and `v3` at `48be5743e6774a5926ba01d1d88bbc2886caac7c`. Do not move either. Check that `v2.0.0-rc.4` does not already exist locally or remotely; if occupied, choose a new version, update all versioned documents and rebuild.
3. Ensure the tree is clean. Create an annotated tag on the reviewed source commit: `git tag -a v2.0.0-rc.4 -m "RigMonitor 2.0.0-rc.4" HEAD`. Record `git rev-parse HEAD` and `git rev-parse 'v2.0.0-rc.4^{commit}'`; they must agree.
4. Build from that clean tagged tree into a fresh ignored directory:

```powershell
.\scripts\publish.ps1 -RequireTaggedSource -OutputDirectory artifacts/publication-rc4
```

The script refuses a dirty tree, mismatched tag or unresolved license status. It does not publish anything. `manifest.json` records the source revision, version, exact EXE SHA-256 and size. Its distributionReady must be true. Verify the EXE metadata and embedded source revision, inventory, all checksum lines and both ZIP contents. Run Windows, browser, Guest/Login and onboarding checks against these exact bytes by copying the EXE/manifest to `release/` temporarily; restore the tracked candidate manifest afterwards without changing the source tag. Do not rebuild after approval without rechecking hashes.

## Upload a complete release

Push the reviewed branch and new tag normally, never with force. Example after owner approval: `git push origin HEAD` followed by `git push origin refs/tags/v2.0.0-rc.4`.

Create a draft prerelease (future action only):

```powershell
gh release create v2.0.0-rc.4 --repo alabudaba/RigMonitor --verify-tag --draft --prerelease --title "RigMonitor 2.0.0-rc.4" --notes-file artifacts/publication-rc4/RELEASE-NOTES.md
gh release upload v2.0.0-rc.4 artifacts/publication-rc4/RigMonitor.exe artifacts/publication-rc4/RigMonitor-2.0.0-rc.4-win-x64.zip artifacts/publication-rc4/RigMonitor-2.0.0-rc.4-sources.zip artifacts/publication-rc4/manifest.json artifacts/publication-rc4/desktop-inventory.json artifacts/publication-rc4/LICENSE artifacts/publication-rc4/THIRD-PARTY-NOTICES.md artifacts/publication-rc4/RELEASE-NOTES.md artifacts/publication-rc4/SHA256SUMS --repo alabudaba/RigMonitor
```

Do not use `--clobber`. Inspect every asset in the draft. Publish only after explicit owner approval, using the Releases UI or `gh release edit v2.0.0-rc.4 --repo alabudaba/RigMonitor --draft=false`. Keep all notices and corresponding source archives available alongside the binary for each version. The standalone EXE embeds the notices and source/replacement information, and the full Windows ZIP includes them externally.

## Verify GitHub downloads before enabling the website

After publication, run the read-only verifier:

```powershell
node scripts/verify-github-release.js artifacts/publication-rc4
```

It resolves annotated/lightweight tags to the exact built commit, checks public release assets against canonical URLs, downloads every required asset, checks SHA-256 and compares the published checksum document. Only success writes github-verification.json. A draft or nonexistent release cannot pass.

Copy that directory's manifest.json and generated github-verification.json into release/. The website metadata can be committed in a subsequent deployment commit; do not move the binary's source tag to that later commit. The receipt contains public artifact metadata only and is a trusted local deployment input, not a cryptographic signature. Record its version/checksum in the deployment review.

With separate deployment authorization, validate the EXE-free Docker image and switch ENABLE_DOWNLOADS=true / DOWNLOAD_MODE=github. Test `/download` through the ordinary browser button and verify the downloaded bytes against the approved manifest, then repeat Guest and Login setup using disposable accounts. Until this is done, retain ENABLE_DOWNLOADS=false. A GitHub outage should not fall back to an untrusted executable URL. See docs/deployment.md for cost assumptions and existing-volume preservation.

## Branding on GitHub

GitHub's file/folder table shows the last commit touching each path. A normal RigMonitor commit updates the changed rows. Historical `Fieldmeter` subjects remain in history; rewriting them would change commit identities and endanger tags. Do not make meaningless file changes solely to replace a displayed commit subject. A compatibility filename or key need not be renamed to display RigMonitor in the app.
