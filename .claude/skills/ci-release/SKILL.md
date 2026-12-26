---
name: ci-release
description: Change build, CI, release, or deployment workflows when artifact or environment behavior is affected.
---

<!-- Generated from .agents/skills/ci-release/SKILL.md. Do not edit. -->

# CI and release workflow

Trace the trigger, permissions, dependencies, secrets, artifact and promotion steps before editing.

- **Order.** Run cheap deterministic checks first. Install from the lockfile, and use the same commands locally and in CI.
- **Permissions.** Give the job token the least access. Pin third-party actions to a full commit hash. Do not expose secrets to code from an untrusted pull request, and take care with `pull_request_target`. Never place untrusted text, such as a branch name or title, directly in a shell script.
- **Artifact.** Build once and promote that artifact. Record its version and source revision.
- **Release.** Separate reversible from irreversible steps. Before deployment, know the health signal, who watches it, the rollback command and whether a schema change prevents rollback.

Test commands or workflow syntax locally where possible, and distinguish a dry run from a real pipeline run. Deploying, publishing, tagging or changing secrets needs the user's authorization.
