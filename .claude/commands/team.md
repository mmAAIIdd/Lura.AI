---
description: Run a task through separate Builder and Verifier subagents
argument-hint: task, or project-context/SPEC.md
disable-model-invocation: true
---

<!-- Generated from .agents/harness/commands/team.md. Do not edit. -->

Carry out this task through separate subagents: $ARGUMENTS

The user asked for the delegated route, so use it even if the task looks small. Follow `.agents/harness/docs/workflow.md`.

1. Read `project-context/HANDOFF.md`, and `project-context/SPEC.md` when the task refers to it. Write numbered acceptance criteria that can be checked.
2. Use `scout` first when the affected files or contracts are unknown.
3. Start one `builder` per independent part, all in one message. Give each its files, the criteria and the selected Skills. A new page or screen includes `frontend-design`.
4. Inspect the actual diff. Start the app if a criterion concerns what the user sees, and note its URL.
5. Give a fresh `verifier` the criteria, the changed paths and the URL. Do not include Builder's conclusions.
6. Add `auditor` or one specialist only for a material risk that the task contains.
7. If a criterion fails, send Builder one bounded repair and ask the same Verifier to recheck the failed criteria. Stop after two repair cycles.
8. Update `project-context/CHANGES.md` and `HANDOFF.md`, then commit and push the current branch. Report which subagents ran, each criterion's result, and anything not checked.
