---
name: planning
description: Turn an unclear or multi-step request into agreed criteria and small ordered tasks before code is written; skip for a known local edit.
---

<!-- Generated from .agents/skills/planning/SKILL.md. Do not edit. -->

# Planning

1. **Restate the outcome.** Write what a user or caller will observe when the work is done. Read the affected code first.
2. **Resolve what matters.** Choose the sensible answer yourself and record it where the user can see it. Ask first only where a choice spends money, publishes data or cannot be undone.
3. **Set the boundary.** Name what is out of scope. Prefer the smallest change that meets the outcome, and reuse what the project already has.
4. **Write checkable criteria.** Each needs an observable result and a way to check it. "Handles errors" is not checkable. "An expired token returns 401 and writes nothing" is.
5. **Slice vertically.** Each task delivers one working behavior through every layer it touches and leaves the project passing. Put the riskiest unknown first. Avoid a "write all tests" or "build all models" task.
6. **Specify each task.** Give the goal, exact paths, criteria IDs, the check command and its dependencies. Another agent should be able to start from the task alone.

When the work spans several tasks or sessions, write `project-context/SPEC.md` first, using this [outline](references/spec.md). Interview the user only when they ask for it, for example with `/spec`.

Stop and replan when a discovery invalidates a criterion or widens the scope. Do not quietly stretch the task.

A plan is ready when every criterion belongs to a task, every task has a check, and no step says "to be decided".
