---
name: verification
description: Prove a result with fresh evidence before reporting work as done, fixed or passing, and before a commit or handoff.
---

<!-- Generated from .agents/skills/verification/SKILL.md. Do not edit. -->

# Verification

A claim needs evidence from the current revision. A result from before the last edit does not count.

1. List the claims you are about to make and the acceptance criteria.
2. For each, name the command or observation that would show it false.
3. Run it in full. Read the exit status, the failure count and the number of tests that ran. Zero tests executed is not a pass.
4. Inspect the actual diff for leftover debug code, unrelated edits, secrets, and disabled or weakened tests.
5. Report each criterion as passed, failed or not checked, with its evidence.

| Claim | Evidence needed | Not enough |
| --- | --- | --- |
| Bug fixed | The original reproduction now passes | The code was changed |
| Regression test works | It fails without the fix and passes with it | It passes once |
| Build works | The build command exits 0 | Lint or type check passes |
| Another agent finished | The diff and a check run by root | The agent's report |
| UI works | The flow exercised in a rendered page | The component compiles |

When a check cannot run, say which one, why, and what remains at risk. A failing check is a result to report. Do not edit the check to make it pass.
