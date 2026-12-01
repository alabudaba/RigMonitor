# Release process

## Prepare

Resolve the findings in [licensing-status.json](licensing-status.json) and retain the [third-party notices](../THIRD-PARTY-NOTICES.md), corresponding source archives and [relinking instructions](RELINKING.md). See [release preparation evidence](RELEASE-PREPARATION.md) for the historical audit; later dependency changes require updated evidence. Do not mark distribution ready without resolving all applicable blockers.

Review source changes, run relevant regression tests, verify the Linux build, and commit the reviewed source. Use a clean tree and an unused version tag matching the project version. Do not move historical tags.

For RC4, after approval and only if the tag is unused:

```powershell
git tag -a v2.0.0-rc.4 -m "RigMonitor 2.0.0-rc.4" HEAD
.\scripts\publish.ps1 -RequireTaggedSource -OutputDirectory artifacts/publication-rc4
```

The script requires a clean matching tag and resolved licensing status. Verify the resulting executable, manifest, inventory, source packages and SHA256SUMS. Test the exact release bytes.

## GitHub Releases

With owner approval, push the source and tag normally. Create a draft prerelease for that tag through GitHub Releases. Attach the executable, versioned Windows ZIP, corresponding sources ZIP, manifest, desktop inventory, LICENSE, THIRD-PARTY-NOTICES.md, release notes and SHA256SUMS. Verify the assets before publishing.

After publication, the optional read-only GitHub verifier checks the public tag and release assets:

```powershell
node scripts/verify-github-release.js artifacts/publication-rc4
```

This verifies the GitHub copy only. Its receipt is not required by the website.

## Website distribution

Independently prepare release/RigMonitor.exe and release/manifest.json from the same approved build. The Dockerfile packages and verifies these local files. Follow [deployment.md](deployment.md) for validation and owner-approved deployment. The website streams its own executable; there is no GitHub download redirect or runtime GitHub dependency.

Retain matching source archives, notices and checksums for each distributed version. Never overwrite old release assets or rewrite history.
