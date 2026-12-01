# Contributing to RigMonitor

Open an issue describing a reproducible problem or proposed improvement. For security vulnerabilities, follow SECURITY.md and avoid posting credentials or private telemetry. Use synthetic fixtures in issues and screenshots.

Development requires Windows x64, .NET 10 SDK and Node.js 26. Run `npm ci --prefix web`, then `npm test --prefix web` and `dotnet run --project tests/Windows -c Release`. Desktop/browser tests use fixed loopback ports and must run serially; see README.md.

Keep changes focused. Preserve Fieldmeter protocol headers, profile paths, registry keys, mutex names and project references unless a tested migration is part of the change. Use RigMonitor in user-visible text and new commit subjects. Do not rewrite historical commit messages just to change branding.

Include a test result summary with a pull request. Avoid new telemetry fields or hardware integrations without a separate proposal. Update notices, source-lock.json and distribution evidence when changing dependencies. Never include accounts, databases, secrets or personal sensor screenshots in a commit.

RigMonitor contributions use the repository's MIT license. Retain third-party copyright notices and their original licenses. Public releases require clean source, a new tag at the built revision, completed licensing review, passing checks and explicit owner publication. Deployment is a separate action.
