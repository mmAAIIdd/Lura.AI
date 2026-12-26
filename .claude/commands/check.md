---
description: Run the project checks and explain the result
disable-model-invocation: true
---

<!-- Generated from .agents/harness/commands/check.md. Do not edit. -->

Run `node .agents/harness/scripts/run-checks.mjs` and report the result in the user's language.

- Exit 0: name the checks that ran.
- Exit 1: name each failing check, its cause and where the fix belongs. Do not change code unless the user asks.
- Exit 3: no check ran, so nothing is proven. Run it with `--list`, then suggest the smallest useful check for this project.
