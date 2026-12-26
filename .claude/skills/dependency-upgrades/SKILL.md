---
name: dependency-upgrades
description: Add or upgrade a library or runtime when version changes, transitive impact, security advisories or compatibility need review.
---

<!-- Generated from .agents/skills/dependency-upgrades/SKILL.md. Do not edit. -->

# Dependency upgrades

1. Record the installed version, the reason to change and where the package is used.
2. Read the release notes for every major version crossed, from the project's own source. Check supported runtimes and peer requirements.
3. For a new package, first check whether the platform or an existing dependency already does the job. Confirm the exact name, publisher, license and maintenance, and review its install scripts.
4. Upgrade one major change at a time, using the project's package manager. Change the manifest and lockfile together, and review unexpected lockfile entries.
5. Search for removed or deprecated APIs. Run the type check, tests and build, then exercise the feature that uses the package.
6. For an advisory, establish whether the vulnerable code is reachable. Do not use a forced automatic fix, because it can cross declared version ranges.

Report the versions before and after, breaking changes handled, checks run, and whether production behavior was exercised.
