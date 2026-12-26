# Claude Code adapter

This file describes how to run the repository's workflow in Claude Code. The authoritative role contract is in [WORKFLOW](../workflow.md); this page covers Claude-specific loading and permissions.

## Local compatibility

Check `claude --version` in each project before relying on a version-specific feature.

- Claude Code loads root `CLAUDE.md` automatically. Version 2.1.191 does **not** load `AGENTS.md` directly. Native fallback discovery requires 2.1.277+ and, by default, applies only when no `CLAUDE.md`, `.claude/CLAUDE.md`, or `CLAUDE.local.md` exists in the working directory or its ancestors. This module uses explicit `@AGENTS.md` and `@.agents/harness/AGENTS.md` imports in `CLAUDE.md` to load both product instructions and module rules. A Markdown link or a sentence telling Claude to read the file is not an import. Imports load at startup, so keep the imported files short. [Memory and imports](https://code.claude.com/docs/en/memory#import-additional-files), [AGENTS.md version requirements](https://code.claude.com/docs/en/memory#agents-md).
- Claude discovers project subagents in `.claude/agents/`, including subdirectories. `node .agents/harness/scripts/generate-adapters.mjs` creates these native definitions with canonical `.agents/harness/agents/*.md` text embedded; the role documents alone are not registered agents. [Subagent scope and discovery](https://code.claude.com/docs/en/sub-agents#choose-the-subagent-scope).
- Custom subagents load the main session's instruction hierarchy, including a `CLAUDE.md` import. The roles do not set `omitClaudeMd`, because they need the product's own rules. Keep that hierarchy small. [Subagent frontmatter and startup context](https://code.claude.com/docs/en/sub-agents#what-loads-at-startup).
- `claude plugin validate .claude/agents` requires **2.1.233+**. For 2.1.191, inspect the frontmatter and use `claude --debug` if an agent is skipped. [Skipped agent files](https://code.claude.com/docs/en/sub-agents#subagent-files-claude-code-skips).

## Register and invoke roles

Each `.claude/agents/<role>.md` must start with `---` on line 1 and include `name` and `description`. The Markdown body is that subagent's system prompt. A concise read-only adapter can use this shape:

```yaml
---
name: scout
description: Investigate a bounded coding task and return a plan without editing.
tools: Read, Grep, Glob
permissionMode: plan
---
```

Verifier is the exception among reviewers: it has `Bash` and browser tools, and `hook-guard.mjs` limits its shell. The five optional reviewers (`code_reviewer`, `ui_ux_reviewer`, `security_reviewer`, `database_reviewer`, `code_optimizer`) use `Read, Grep, Glob` and `permissionMode: plan`; they do not run tests, browse, change code, or call other agents. Pass visual states to UI/UX Reviewer and measured baseline/target to Code Optimizer. Claude includes custom-agent descriptions in startup context but loads each full role prompt only on invocation, so keep descriptions short and do not preload every Skill. [Subagent context cost](https://code.claude.com/docs/en/sub-agents), [Skill preloading](https://code.claude.com/docs/en/sub-agents#preload-skills-into-subagents).

Use `tools` as an allowlist; omitted `tools` inherits the available tool pool. Do not list `Agent` for roles that must not delegate. `skills` preloads the **full** named skill content at startup; these generated agents omit that field and the native `Skill` tool. For a selected portable Skill, pass its safe name in `selected_skills` and let the delegated agent read `.agents/skills/<name>/SKILL.md` with `Read`; if file access fails, root must provide the needed content explicitly. The current documentation lists `model`, `disallowedTools`, `permissionMode`, `maxTurns`, `skills`, `hooks`, and `isolation` among frontmatter fields; the client silently ignores unrecognized fields, so validate behavior against the installed version. [Frontmatter reference](https://code.claude.com/docs/en/sub-agents#frontmatter-reference), [tool restrictions](https://code.claude.com/docs/en/sub-agents#available-tools), [skill preloading](https://code.claude.com/docs/en/sub-agents#preload-skills-into-subagents).

The main Claude session acts as Orchestrator. Delegate only when the route needs it. Pass the [task packet](../../contracts/README.md) in the actual Agent call. A non-fork subagent has a fresh context window: it does not inherit the main conversation, prior file reads, or invoked skills. It does receive its own prompt, task message, applicable instruction files, and explicitly preloaded skills. The orchestrator passes a distilled result from one role to the next. [Subagent context](https://code.claude.com/docs/en/sub-agents#what-loads-at-startup), [chaining](https://code.claude.com/docs/en/sub-agents#chain-subagents).

A role names its model and effort through `claude.model` and `claude.effort` in `adapters/manifest.json`; regenerate the adapters after a change. [Workflow](../workflow.md#model-choice) explains the assignment. A model passed in the Agent call takes precedence, so root can raise Builder to `opus` for one hard task.

## Token use

These settings lower the cost of an ordinary task without dropping a check:

- `SessionStart` supplies the product file list, the checks and `HANDOFF.md` in one compact block, up to about 5,000 characters. The agent does not spend several requests on them.
- `CLAUDE_CODE_GLOB_HIDDEN=false` in the project's `env` keeps the module's folders out of `Glob` results. It also hides other dotfiles, such as `.github`; the agent still reads them by path, and `Grep` is unaffected. Set the variable to `true` in the product to turn this off.
- Verifier lists its browser tools by name. A server wildcard loads the definition of every tool in that server.
- `CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS=5` and `CLAUDE_CODE_WORKFLOW_MAX_CONCURRENT_AGENTS=5` cap parallel subagents; Claude Code refuses to start a sixth until one finishes. Resumed subagents, Ultracode sessions and agent teams are outside the first cap. `CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH=1` keeps a subagent from starting its own. [Concurrent limit](https://code.claude.com/docs/en/sub-agents#concurrent-subagent-limit).
- `maxTurns` stops a role that goes in circles. Claude Code returns its partial output, and root can resume it.
- Scout runs on Haiku. Skills stay out of the context until a task needs them.

On the user's side, `/clear` or a new chat between unrelated tasks saves the most, because each request resends the whole conversation. `HANDOFF.md` carries the state over. `/usage` shows what the tokens went to. [Costs](https://code.claude.com/docs/en/costs).

## Permission and verification boundaries

- Scout, Auditor, and optional reviewers have `Read, Grep, Glob` only, with `permissionMode: plan`. Verifier adds `Bash`, the desktop app's browser and Playwright MCP, with `permissionMode: default`, so that it can run checks and open the app. Tools that are not connected are ignored. Verifier starts in a fresh non-fork context and inspects actual files, diff, and raw check output supplied by root; Builder's report is a locator, not evidence. Avoid the `fork` subagent type for independent review because it inherits the main conversation. [Plan permission mode](https://code.claude.com/docs/en/sub-agents#permission-modes), [fork context](https://code.claude.com/docs/en/sub-agents#how-forks-differ-from-other-subagents).
- `Bash` alone would let Verifier run anything. The project's `PreToolUse` hook therefore denies every Verifier command except the check runner, read-only Git and listed `playwright-cli` actions. Its browser tools are listed one by one, so Playwright's `browser_run_code_unsafe` is not available to it. The limit exists only where the installer's `.claude/settings.json` is active and Node is on `PATH`; without it, treat Verifier as able to write. The browser tools can change data in the app under test, so point them at a local or test instance. The project checks themselves can execute any code in the product's test scripts. [Tool restrictions](https://code.claude.com/docs/en/sub-agents#available-tools), [conditional hooks](https://code.claude.com/docs/en/sub-agents#conditional-rules-with-hooks).
- A subagent's `permissionMode` can be overridden by the main session's `bypassPermissions`, `acceptEdits`, or `auto` mode. Never treat frontmatter alone as a hard guarantee of read-only operation. [Permission inheritance](https://code.claude.com/docs/en/sub-agents#permission-modes).
- `isolation: worktree` requires a Git repository. It creates a separate checkout by default from the repository's default branch, so it does not automatically contain Builder's uncommitted edits. Give Verifier the exact committed revision or patch when using it. [Worktree isolation](https://code.claude.com/docs/en/sub-agents#frontmatter-reference).
- Agent teams are experimental, disabled by default, and add coordination and token cost. This sequential Scout → Builder → Verifier → Auditor workflow uses ordinary subagents; no agent team is required. [Agent teams](https://code.claude.com/docs/en/agent-teams#enable-agent-teams).

Before calling verification independent, confirm that Claude actually spawned a separate non-fork subagent, passed it the expected revision, and that it ran the checks it reports. Record any unsupported tool or permission behavior as an unverified limitation instead of a passing result.
