# Optional Codex runtime extension

Native subagents and Skills work through the active client without this extension. To add this executable to a product, run `node install.mjs C:/work/product --with-runtime` from the module distribution. Existing installations can use `node .agents/harness/scripts/adopt.mjs C:/work/product --with-runtime` from another module copy. Root npm/package/CI files are never needed for this extension.

The Node 24 runtime starts real Codex CLI processes with separate contexts, a read-only policy for planning/review and workspace-write for implementation. It uses your existing `codex login`; no new API credential is required. Claude/Gemini role files remain available for their native clients, but the autonomous executable currently supports Codex only. Node 24+ and a Codex CLI supporting `exec --ignore-user-config --output-schema` are required; the local live check used `0.162.0-alpha.17.2`.

## Start a project

Run these commands from the product root after installing the runtime extension, replacing `C:/work/product` with your trusted Git project:

```powershell
node .agents/harness/scripts/harness.mjs doctor
node .agents/harness/scripts/harness.mjs init --project C:/work/product
node .agents/harness/scripts/harness.mjs run --project C:/work/product --task "Implement the required change and verify its acceptance criteria."
```

`init` detects existing npm lint, typecheck, test and build scripts. Read the resulting `harness.project.json`: checks and setup are trusted executable/argument arrays, and root runs them in a disposable worktree. A package lock enables `npm ci` setup, including package lifecycle scripts. Use this system only with repositories and dependencies you trust. Review or remove setup when your project requires a different dependency workflow. Review `acceptance_paths` before running; the generated npm list is a starting point, not a complete dependency audit.

The source checkout must have a committed baseline and no local modifications; only an untracked `harness.project.json` is allowed. The runtime creates an isolated detached worktree and never commits, pushes, deploys or alters your active source files during execution. Files ignored by Git and remote services still require environment-specific controls; a worktree does not sandbox arbitrary project scripts.

For other stacks, create a complete configuration with actual project check commands. For example, a Python project with a working test suite:

```json
{
  "version": 1,
  "provider": "codex",
  "model": null,
  "checks": [["python", "-m", "pytest"]],
  "setup": [],
  "timeout_ms": 600000,
  "max_repairs": 2,
  "max_tasks": 12,
  "scope": ["."],
  "acceptance_paths": ["tests/acceptance", "pytest.ini", "conftest.py"]
}
```

Model `null` preserves the installed CLI's default. Use a concrete model only when your account supports it. The runtime rejects missing checks instead of claiming untested success. A detailed UTF-8 specification can be passed with `--task-file specification.md` instead of `--task`.

Setup and checks run code that a model may have written, so they do not inherit your whole environment. They receive only common toolchain variables such as `PATH`, `HOME` and `TEMP`. Name anything else a check needs in `env`, for example `"env": ["DATABASE_URL_TEST"]`. List names, never values, and use test credentials only.

This limits what leaks through the environment. It is not a sandbox: commands can still use the network and read files your account can read, including the home directory. For code or dependencies you do not trust, run the whole harness in a container or a virtual machine without personal credentials.

The model's file tools also refuse common credential files such as `.env`, `.npmrc`, `credentials.json`, private keys and Terraform state. Matching is by name, so a secret stored in an ordinary source file is still readable.

`scope` is the maximum implementation area, including development tests. `acceptance_paths` names protected files or directories and takes precedence over scope. Include every acceptance test, helper it imports, fixture that determines the expected result, and relevant configuration. The runtime additionally protects present package manifests, lockfiles, common root test configuration, direct check script arguments, npm script entrypoints, and statically imported local JavaScript helpers outside the editable scope. Imports into the implementation area remain editable, so any acceptance helper there must be listed explicitly. Dynamic imports, generated tests, non-JavaScript imports, unusual configuration names, and data loaded at runtime also require explicit paths. If the dependency closure is uncertain, protect the whole acceptance directory. The file server denies writes and deletes to protected paths; root fingerprints them before and after stages and before every command, final acceptance, resume, and apply. A passing model verdict cannot override a changed protected file.

For a known, reversible change to one existing tracked file, add `--quick` to `run`. It uses the supplied goal as the single task and final criterion, runs baseline and final acceptance checks, and requires one independent Verifier stage. It omits Scout planning and a duplicate final review. The option rejects directory or multi-file scopes. Use the normal route when discovery, multiple files, a specialist, or material risk is involved. Event records include stage and check durations so the saved journal can show whether this route actually saves time for a project.

Existing `harness.project.json` files need `acceptance_paths` before a new run. Old in-progress runs without a recorded boundary cannot resume. To legitimately change acceptance tests, stop the run, review the proposed test and its expected behavior outside Builder, commit that change as a new trusted baseline, update `acceptance_paths` if needed, and start a new run. The runtime never silently accepts a modified check within the same run.

## Execution and recovery

Builder reports its changes and leaves check execution to root. Reviewers receive bounded previews of changed paths, fingerprints, the cumulative diff and command statuses. Use `read_artifact` for raw output and full scope evidence when needed. Repairs receive failed checks and review findings, with details in `repair-feedback.json`. Root still runs the same acceptance checks and validates the full scope. A malformed read-only report gets one retry. Invalid or blocked Builder reports preserve work and stop the run.

The planner inspects the project and produces ordered tasks and final acceptance criteria. Builder implements one task at a time. Root checks actual changed paths and runs configured checks. A fresh Verifier inspects the files, diff and root output. Material-risk tasks also receive Auditor review. Concrete failures are sent back to Builder up to `max_repairs`; the complete original goal receives a final verification after all tasks.

Before planning, root records a baseline check run. An intermediate task can retain a previously failing check while later tasks remain, but it cannot introduce a new failing check or pass a failed task criterion. Final acceptance requires **every configured check** to pass; known baseline failures are not exempt. A failed complete-goal review receives its own bounded repair cycle. Passing model reports cannot override failing final check exit statuses.

Each CLI process receives a dedicated stdio MCP file server. Reader instances expose no write/delete methods. Builder instances enforce the assigned paths, reject traversal, secret paths, symbolic/hard links and stale file hashes, and preserve existing file permissions. Shell is disabled in model processes; root runs the trusted check commands. The provider records direct file/artifact calls and refuses a read-only stage that has no actual inspection in its tool trace. Skills use `read_skill` for their complete resource trees; reviewer evidence uses `read_artifact` for root checks and the actual diff. Native CLI profile files alone do not provide these runtime boundaries.

State is stored outside the source checkout, under `%LOCALAPPDATA%/coding-harness` on Windows or the local state directory on other systems. Each run has `state.json`, an append-only event journal, role packets/results, raw process logs, check results, a patch and its worktree. These artifacts may contain source code and process output; keep them local. `doctor` prints the directory and authentication status, never credentials.

```powershell
node .agents/harness/scripts/harness.mjs status C:/path/to/run
node .agents/harness/scripts/harness.mjs resume C:/path/to/run
node .agents/harness/scripts/harness.mjs apply C:/path/to/run
node .agents/harness/scripts/harness.mjs clean C:/path/to/run --discard
```

Ctrl+C interrupts the active child process and preserves progress. Resume refuses a still-live root/child process, acquires the project lock, checks the worktree and repeats verification for uncertain work. Inspect `state.json` and raw logs when a provider, setup or check fails. The run stays incomplete when checks, criteria or provider evidence do not prove success.

`ready` means the isolated result passed configured checks and the final review. `apply` is a separate explicit command: it checks that the source revision and reviewed file hashes have not changed, validates the patch and applies it to the active checkout. The result remains uncommitted for your normal review/commit process. After a successful apply, the worktree is removed while reports, logs and the patch stay. Use `clean --discard` to drop the worktree of a run you will not apply. Authentication, service access, sufficient account quota and a supported installed CLI are external prerequisites.

## Verification

Use `node .agents/harness/scripts/live-smoke.mjs --skills` for a versioned API contract. It requires Scout to select only `api-contracts` and the protected check to pass for both versions. Run the command with no flag to verify that a routine edit selects no Skills. Use `--multi` for two separately scoped changes that exercise incremental and final acceptance.

```powershell
node .agents/harness/scripts/generate-adapters.mjs --check
node .agents/harness/scripts/validate.mjs
node .agents/harness/scripts/context-audit.mjs --check
node --test
node .agents/harness/scripts/live-smoke.mjs
```

The deterministic suite exercises recovery, scope rejection, check failure/repair, locking, structured responses, timeouts and guarded apply. The optional live smoke spends real model usage and exercises a tiny disposable Git project through actual CLI planning, editing, checks, fresh reviews and apply. It preserves its evidence location. Passing this smoke proves that bounded scenario on that client/account; it does not guarantee arbitrary product goals or production safety.
