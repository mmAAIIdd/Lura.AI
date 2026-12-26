---
name: debugging
description: Find the cause of a bug, failing test or unexpected behavior through a reproducible signal, then fix it and prevent its return.
---

<!-- Generated from .agents/skills/debugging/SKILL.md. Do not edit. -->

# Debugging

Do not change product code until a signal fails for the reported reason.

1. **Get a failing signal.** Read the whole error and stack trace. Find one command that reproduces the exact symptom: a test, a request, a CLI call with a fixture or a browser script. Make it quick and repeatable by fixing the time, seed, data and network. If you cannot reproduce it, report what you tried and which environment, artifact or access is missing.
2. **Reduce it.** Remove inputs, configuration and steps one at a time while it still fails.
3. **Locate the boundary.** Compare with a similar case that works. Check recent changes, and use `git bisect` when a good revision is known. Follow the bad value back to where it first became wrong.
4. **Test causes.** List a few plausible causes, each with an observation that would rule it out. Test the most telling one first and change one variable at a time. Give temporary logs a unique tag, and keep secrets out of them.
5. **Fix the source.** Turn the reduced case into a regression test at the level where the fault occurs, and watch it fail. Make one fix with no unrelated cleanup, and watch it pass.
6. **Close.** Rerun the original case and the nearby tests. Remove tagged logs. Search for the same mistake elsewhere and report what you find.

**Intermittent failure.** Raise its rate before looking for the cause: repeat it, run in parallel, add load or shift timing. Record failures per run before and after the fix. Replace fixed sleeps with waiting for a condition.

**Stop after three failed fixes.** Undo them, list what each one ruled out, and question the design or the reproduction with root. A passing run that never reproduced the failure leaves the diagnosis unproven.
