# Gemini CLI adapter

The [workflow](../workflow.md) defines routing and task packets. Gemini CLI documents separate subagent contexts and per-agent tool lists; the main session still owns delegation and the final decision. Check the installed CLI version, native discovery, and actual tool restrictions in each project. [Subagent reference](https://geminicli.com/docs/core/subagents/)

## Entrypoints and context

- Gemini CLI automatically loads `GEMINI.md` files from the user, workspace hierarchy, and relevant directories as files are accessed. `@./path.md` **imports** another file into that persistent context; an ordinary Markdown link does not. This module explicitly imports `@./AGENTS.md` and `@./.agents/harness/AGENTS.md` to load product instructions and module rules. Keep root `GEMINI.md` short and load task context deliberately. Use `/memory show` to inspect what was loaded. [Context file reference](https://geminicli.com/docs/cli/gemini-md/)
- Project subagents live in `.gemini/agents/*.md`. Each file starts with YAML frontmatter, then the agent's system prompt. `name` and `description` are required. `node .agents/harness/scripts/generate-adapters.mjs` embeds the canonical role text in these native files. [Subagent reference](https://geminicli.com/docs/core/subagents/)
- Five optional read-only reviewers (`code_reviewer`, `ui_ux_reviewer`, `security_reviewer`, `database_reviewer`, `code_optimizer`) are available only when their domain matters. They use `read_file`, `grep_search`, and `glob`, without shell, write, browser, database, or delegation tools. Pass the exact diff and needed artifacts; Gemini `read_file` supports images for supplied UI screenshots. Without rendered states or performance measurements, reviewers report coverage limits. [Subagent tools](https://geminicli.com/docs/core/subagents/), [file tools](https://geminicli.com/docs/tools/file-system/)
- Workspace skills may live in `.agents/skills/<name>/SKILL.md` or `.gemini/skills/<name>/SKILL.md`. Gemini initially exposes skill metadata; activation loads the instructions and requires consent. Generated delegates use their granted `read_file` tool to read each `selected_skills` file explicitly, or receive a sourced excerpt when access is unavailable. [Skills reference](https://geminicli.com/docs/cli/skills/)

Example native Scout definition at `.gemini/agents/scout.md`:

```md
---
name: scout
description: Investigate unfamiliar code and return a concise implementation plan. Do not edit files.
kind: local
tools:
  - read_file
  - list_directory
  - glob
  - grep_search
max_turns: 20
---

Investigate only the task packet supplied by the main session. Return the Scout result contract from docs/workflow.md. Do not change files or delegate.
```

`tools` is the native allowlist. If omitted, the subagent inherits all parent tools. Builder has write tools; Scout, Verifier, Auditor, and optional reviewers have file-reading tools only. Root runs checks outside Builder's context and gives Verifier raw output, exit status, and the target revision. Adding `run_shell_command` to a custom Verifier would permit arbitrary commands, so it needs a separately tested sandbox. Subagents have separate histories and cannot invoke other subagents, even with `tools: ["*"]`. Pass the relevant context, exact paths, revision, acceptance criteria, and output contract in **each** invocation. [Subagent isolation and schema](https://geminicli.com/docs/core/subagents/)

## Enforcement and operating modes

- Gemini's Policy Engine can restrict tool calls by `subagent` in a user policy at `~/.gemini/policies/*.toml` using `[[rule]]`, `toolName`, and `decision`. **Workspace policies in `.gemini/policies/*.toml` are currently non-functional**; do not present a repository policy file as enforced. Prefer explicit `tools` lists for portable repository definitions. The Policy Engine reference is authoritative for syntax; an example on the subagent page uses conflicting keys. [Policy Engine reference](https://geminicli.com/docs/reference/policy-engine/)
- Project hooks in `.gemini/settings.json` can intercept tools. They run commands with user privileges and require trust when a project hook changes. Hook output must be valid JSON on stdout; malformed output can fail open. Use hooks only with a tested script and never treat prose alone as a permission boundary. [Hooks overview](https://geminicli.com/docs/hooks/), [hook I/O reference](https://geminicli.com/docs/hooks/reference/)
- Plan Mode can be entered with `gemini --approval-mode=plan` or `/plan`. Its default policy limits tools to research and plan writing. Custom subagents are not automatically enabled in Plan Mode; enabling one requires a user-level policy. Plan Mode is useful for Scout work, but do not assume it enforces a role after the mode changes. [Plan Mode reference](https://geminicli.com/docs/cli/plan-mode/)

Use `/about`, `/agents list`, `/agents reload`, `/skills list`, and `/memory show` to inspect the installed version, discovered agents and skills, and loaded context. Run an actual delegated task before claiming that isolation or tool restrictions work in a particular installation. [CLI commands](https://geminicli.com/docs/reference/commands/)
