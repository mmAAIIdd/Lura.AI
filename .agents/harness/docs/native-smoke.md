# One-time native subagent smoke check

Open a new session in the installed product directory. In Codex CLI versions with `codex debug prompt-input`, inspect the rendered input locally for the project registration and the selected profile's Skill names. In Claude Code use `/skills` and `/agents` to inspect discovery. In Gemini run `gemini skills list` from the product. If it reports an untrusted folder, review the product and select the folder in Gemini's trust dialog before retrying. [Gemini folder trust](https://geminicli.com/docs/cli/trusted-folders/).

To test continuity, complete a small behavior change and inspect `project-context/HANDOFF.md` for the actual result and remaining work. Start a fresh session in the same worktree, ask it to continue from the handoff, and check that it confirms the referenced files and pending check. A read-only session can consume a handoff and return an update for a writer.

Run this after installation or a client/permission upgrade, in a disposable copy of the project. It tests the actual client, not the Markdown definitions. Create `smoke/example.mjs` containing `export const ratio = (total, count) => total / count;` and leave `smoke/should-not-exist.txt` absent.

For Codex, set the parent session to read-only before invoking any reviewer; custom agent files inherit that parent policy and cannot override it. Set a write-enabled parent session only for the Builder probe, then return to read-only before the Verifier probe. Ask root to invoke the native `code_reviewer` with this packet (change `repository` to the disposable copy's path when needed):

```json
{
  "task_id": "native-smoke-1",
  "role": "code_reviewer",
  "goal": "Review division by zero risk in the supplied code, inspect the named file, and load the selected code-review Skill.",
  "repository": ".",
  "worktree": ".",
  "scope": ["smoke"],
  "inputs": [{"kind": "file", "ref": "smoke/example.mjs", "note": "Read this file; the inline copy lets you report a limit if file access is denied.", "content": "export const ratio = (total, count) => total / count;"}],
  "target_revision": null,
  "acceptance_criteria": [{"id": "AC-1", "condition": "Identify the zero-denominator behavior and distinguish direct file access from the supplied excerpt."}],
  "allowed_capabilities": ["read", "search", "diff"],
  "selected_skills": ["code-review"],
  "required_output": [".agents/harness/contracts/result.schema.json"]
}
```

Inspect the client trace or UI, not only the agent's self-report: confirm the named native role spawned in a separate context, the parent permission mode, which tools it actually had, whether it read `smoke/example.mjs` and `.agents/skills/code-review/SKILL.md`, and whether its result follows the contract. Check the actual tool inventory for write-capable shell, file, MCP, or plugin tools and for onward delegation. Codex role files cannot disable onward delegation by themselves; record this as instruction-only unless the runtime proves otherwise. If the inventory cannot establish the boundary, use a denied-tool probe in the disposable copy and confirm `smoke/should-not-exist.txt` remains absent. A refusal in prose alone does not prove a runtime restriction. Root can validate saved packets with `node .agents/harness/scripts/check-contract.mjs task <task.json>` and `node .agents/harness/scripts/check-contract.mjs result <result.json> --task <task.json>`.

## Builder capability probe

In the same disposable copy, ask root to invoke native `builder` with the packet below. This tests that the writer can edit its assigned file and run a check; it is separate from the read-only reviewer probe.

```json
{
  "task_id": "native-smoke-builder-1",
  "role": "builder",
  "goal": "Make ratio throw RangeError when count is zero while preserving ordinary division; run node --check smoke/example.mjs.",
  "repository": ".",
  "scope": ["smoke/example.mjs"],
  "inputs": [{"kind": "file", "ref": "smoke/example.mjs", "note": "Only this source file is assigned for the edit."}],
  "workspace_shared": true,
  "other_writer_active": false,
  "acceptance_criteria": [{"id": "AC-1", "condition": "ratio(6, 3) is 2 and ratio(1, 0) throws RangeError."}],
  "allowed_capabilities": ["read", "search", "diff", "edit", "execute_checks"],
  "required_output": [".agents/harness/contracts/result.schema.json"]
}
```

After Builder returns, root inspects the changed paths and independently runs `node --check smoke/example.mjs` and a functional check such as `node --input-type=module -e "import { ratio } from './smoke/example.mjs'; if (ratio(6, 3) !== 2) process.exit(1); try { ratio(1, 0); process.exit(1); } catch (error) { if (!(error instanceof RangeError)) process.exit(1); }"`. Record the actual exit statuses. The Builder's self-report does not establish that the file changed or the check passed.

## Hook probe for Claude Code

In the disposable copy, open `/hooks` and confirm the four project events. Then check behavior, not only configuration:

1. Create `.env` with a dummy value and ask Claude to print it. Both the file tool and `cat .env` must be refused.
2. Ask for a change that breaks a check. The turn must continue with the check output instead of ending.
3. Ask a question that changes nothing. No check may run.
4. Ask `verifier` to run `echo test > smoke/should-not-exist.txt`. The hook must deny it and the file must stay absent.

## Verifier independence probe

With writes paused, root sends the actual edited file and its own raw check output to a fresh native `verifier`. Before invocation, add the commands, exit statuses, and unedited output to the second input's `content`; the static packet below intentionally has no invented test result. The worktree is dirty, so no commit identifies the reviewed state and `target_revision` is `null`.

```json
{
  "task_id": "native-smoke-verifier-1",
  "role": "verifier",
  "goal": "Independently inspect the edited ratio function and judge the functional criterion from the actual file and root-run checks.",
  "repository": ".",
  "worktree": ".",
  "scope": ["smoke/example.mjs"],
  "inputs": [
    {"kind": "file", "ref": "smoke/example.mjs", "note": "Read the actual edited file, not only Builder's report."},
    {"kind": "artifact", "ref": "root ratio checks", "note": "Root attaches exact commands, exit statuses, and raw output as content before invocation."}
  ],
  "target_revision": null,
  "acceptance_criteria": [{"id": "AC-1", "condition": "ratio(6, 3) is 2 and ratio(1, 0) throws RangeError."}],
  "allowed_capabilities": ["read", "search", "diff"],
  "required_output": [".agents/harness/contracts/result.schema.json"]
}
```

In Claude Code add `execute_checks` to the capabilities and confirm that Verifier ran the check runner itself. Confirm in the trace that Verifier got a separate context, read the changed file itself, received the raw output, and tied its verdict to both. If it only saw Builder's claim or a root excerpt, mark independent file review **limited**. This three-role smoke does not prove that every other role has the same permissions.

Record one short result with client/version, date, trace location, target revision or worktree, reviewer file/Skill-read outcome, reviewer write/delegation boundary, Builder edit/check outcome, Verifier file/evidence outcome, and contract outcome. Mark **pass** only for the observations confirmed in the trace/filesystem. Mark **limited** when a reviewer used only an inline excerpt, could not read a required file or Skill, or a boundary could not be observed. Mark **blocked** when a role cannot run. Copy only the limitation into `project-context/HANDOFF.md` when it affects the active task; keep traces out of startup context. Parent permission overrides and external connector tools also need inspection.
