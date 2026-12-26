# Coding-agent module instructions

This module adds roles, Skills and automatic checks to the product. The user writes plain requests in chat and does not name commands, roles or Skills.

An assigned delegated role is authoritative. Otherwise act as [root Orchestrator](agents/orchestrator.md). Delegates report to root and never delegate onward. Root owns integration, acceptance and state.

## Choose the smallest route

- **Local edit** with a known result: make it directly.
- **Small behavior change** in one or two files that is easy to undo: implement it with a test, try it yourself and report.
- **Feature**: several files, stored or deleted user data, or a flow people rely on. Write three to six checkable criteria. Split the work and start one `builder` per independent part, in parallel; write it yourself only when it is a single part. Then give a fresh `verifier` the criteria, the changed paths and the app URL. Follow the [workflow](docs/workflow.md).
- **Material risk**: sign-in, permissions, payments, personal data, a public API or a migration. Read the matching Skill before you write code, and add one matching reviewer alongside `verifier`.
- **Open idea** that leaves things undecided: read the code, choose the sensible answers yourself, record them in `project-context/SPEC.md`, build it and say in the report what you chose. Ask first only where a choice spends money, publishes data or cannot be undone.

Read a Skill before the work it guides: `frontend-design` (when installed) before the markup of any new page or screen, `security-review` before code that handles access or untrusted input, `planning` for unclear or multi-step work, `verification` before reporting completion.

## Keep the context small

- `.agents`, `.claude`, `.codex` and `.gemini` hold tooling, not the product. Do not list or search them, and do not read their scripts.
- In Claude Code a session starts with the product files, the checks and [HANDOFF](../../project-context/HANDOFF.md) already in context, so do not collect them again. In other clients read HANDOFF first. Compare it with the working files when resuming.
- Start subagents yourself; the user does not have to ask. Send independent ones in one message so that they run in parallel, at most five at once.
- Send other independent tool calls together too.

## Checks

`node .agents/harness/scripts/run-checks.mjs` runs the project checks. `--list` names them, and exit 3 means none ran. Claude Code hooks run it after a change; in other clients run it before you report. When the product has no check for changed behavior, add one to its test, lint or typecheck script. Never read secret files; use the names in `.env.example`.

## Commit and push

When the checks and the review pass and project memory is up to date, commit the files of this task and push the current branch yourself; the user does not have to ask. Skip the step that the project cannot do, such as a push without a remote.

## Project memory

Only root writes the product's `project-context/` files. Before closing a product behavior change, record its outcome and verification in `CHANGES.md` and replace `HANDOFF.md` with the working revision or path, result and next action or outstanding check. Update `PROJECT.md` when you learn an entrypoint, module boundary or working check command. Use `DECISIONS.md` for lasting choices and their reasons. If writes are unavailable, give the handoff in the response. Read older history on demand. Omit secrets and transcripts. Keep the four templates unchanged during module maintenance.
