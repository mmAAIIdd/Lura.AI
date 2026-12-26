# Delegation contracts and Git guards

The [workflow](workflow.md) covers an ordinary interactive task. Open this page for the [autonomous runtime](autonomous-runtime.md), Codex permission limits, or work that needs an auditable record.

## Packets

The [task schema](../contracts/task.schema.json) defines a packet: task ID, role, goal, repository, concrete scope, input references, acceptance criteria, capabilities and required output. Add context, exclusions, worktree, revisions, constraints and selected Skills only when relevant. Builder declares shared-workspace and active-writer status; reviewers state `target_revision`. Use a commit ID only when it identifies the exact reviewed state. For uncommitted changes or a non-Git project use `null`, identify the worktree and supply the diff or file references. Hold writes during review and recheck before final acceptance.

Label previous-agent statements as claims. Set `inputs[].content` to a short excerpt or patch when a delegate cannot access the repository. Do not send transcripts or secrets. For each selected Skill, a delegate reads `.agents/skills/<name>/SKILL.md` once and opens only the references that answer the current question. If access fails, use a sourced excerpt or report the missing Skill. The adapters do not preload Skills.

The delegate returns the [result schema](../contracts/result.schema.json). Root checks task ID and role, then verifies evidence and criterion coverage. Scout returns a map and plan; Builder returns changed paths and self-checks; Verifier and Auditor inspect the actual revision themselves. A Builder report is not independent proof.

## Permission limits

A native adapter is a fixed role profile, and packet validation rejects a capability list narrower than that profile. A packet never revokes a native tool. For a narrower grant, configure and verify a narrower runtime profile first. If runtime permissions exceed the packet, the boundary is unverified and the delegate must not use the extra capability.

The Claude Verifier shell is limited by a hook to the check runner, read-only Git and `playwright-cli`. The Gemini Verifier profile omits shell. Codex may expose shell-based inspection under the parent session's read-only mode; neither runs checks there, so root supplies the raw output. Codex subagents inherit the parent sandbox and tools, so the parent must be read-only during Scout and review stages. Treat limits on onward delegation in Codex as instruction-only unless runtime controls prove otherwise. Label Verifier-run checks, root-run checks and Builder self-checks accurately.

## Deterministic routing

`node .agents/harness/scripts/route.mjs` provides a baseline with explicit Scout and Builder stages for the autonomous runtime; an interactive root performs those stages itself unless a separate context helps. Optional `specialists` names the requested reviewers. For implementation they follow Verifier, before Auditor when present. For a review-only request they replace the generic Verifier stage unless functional criteria also need checking; set `functional_review: true` to retain it. An explicit security or database signal still needs risk classification. The `regression` signal selects Normal; other material risk signals select High.

The [autonomous executable](autonomous-runtime.md) runs each stage as a separate Codex CLI process with explicit parent permissions and scoped file tools. Native profile files alone do not enforce those boundaries.

## Parallel work

At most five subagents run at the same time, whatever the task. Root starts independent tasks in parallel. Builders may run concurrently on disjoint scopes: in an interactive session they may share the folder while their file lists do not overlap, and for the autonomous runtime or audited work each needs its own worktree or sandbox. Root runs installs, generators and anything else that rewrites shared files, one at a time. Run checks with side effects in a disposable checkout. After parallel work root checks overlap, integrates, then verifies the combined revision.

## Git guards

For one Builder, run `node .agents/harness/scripts/check-builder.mjs task.json result.json` to compare the reported paths against actual tracked and non-ignored untracked changes. For parallel Builders in separate worktrees, use `node .agents/harness/scripts/check-parallel.mjs --actual task-a.json task-b.json result-a.json result-b.json`. Worktrees and scopes must be disjoint. These guards inspect changes at a point in time and do not replace runtime permissions. Dirty submodules fail closed; new ignored files are outside this Git comparison. Root verifies the integrated revision before accepting it.

Run `node .agents/harness/scripts/context-audit.mjs` when startup context grows. Its character counts cover this project only, not global instructions or model tokens.
