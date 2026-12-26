---
name: code-review
description: Review a nontrivial diff for requirement gaps, correctness, regressions and maintainability when an independent reading is useful.
---

<!-- Generated from .agents/skills/code-review/SKILL.md. Do not edit. -->

# Code review

Fix the exact revision or diff first. Confirm that it is not empty and includes untracked files. Then make two separate passes, because clean code can still build the wrong thing.

**Pass 1: requirements.** Map each acceptance criterion to the code that meets it. Report missing behavior, behavior nobody requested, and criteria without a test.

**Pass 2: code.** Read changed functions with their callers, then look for:

- Wrong results at boundaries: empty, null, zero, limits, time zones, repeated calls.
- Failure paths: swallowed errors, partial writes, missing timeouts or cleanup.
- Concurrency: check-then-act, lost updates, results arriving out of order.
- Trust: unvalidated input, missing ownership checks, secrets in code or logs.
- Compatibility: changed defaults, response shapes, stored data, removed exports.
- Tests that would still pass if the change were broken.
- Needless complexity: duplicated logic, unused options, an abstraction with one use.

Before reporting a finding, try to disprove it by tracing a concrete input. Then give:

- **Severity.** Blocker (data loss, security or broken requirement), major (wrong in realistic use) or minor.
- **Location, trigger, impact** and the smallest correction.

List unproven concerns as questions. Leave out style that the project's tools enforce. Never say a check passed unless you saw its output. End with a verdict and what you did not review. Do not edit the implementation in a review role.
