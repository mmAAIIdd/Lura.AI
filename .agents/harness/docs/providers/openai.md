# Codex adapter

This page maps the [repository workflow](../workflow.md) to local Codex. Check the installed CLI version, Git state, native agent discovery, and actual child permissions in each project before relying on them.

The [autonomous runtime](../autonomous-runtime.md) starts separate `codex exec` processes and selects read-only or workspace-write at each process boundary. It disables shell tools and supplies its own reader/Builder MCP file surface. This executable has a separate live verification record; it does not prove that interactive custom subagents inherit narrower permissions from these profile files.

## Support matrix

| Surface | What this repository can rely on | Boundary |
| --- | --- | --- |
| Codex CLI / app | `AGENTS.md` is project guidance; `.agents/skills/<name>/SKILL.md` is a discoverable skill; `.codex/agents/<name>.toml` defines a custom local subagent. The main thread delegates and collects results. | Canonical `.agents/harness/agents/*.md` files are not native until generated into `.codex/agents/`. [Instructions](https://learn.chatgpt.com/docs/agent-configuration/agents-md), [skills](https://learn.chatgpt.com/docs/build-skills), [subagents](https://learn.chatgpt.com/docs/agent-configuration/subagents). |
| [Agents API](https://developers.openai.com/api/docs/guides/agents-api/overview) | A managed Codex harness can run durable sessions; `agent.multi_agent.enabled: true` enables subagents with separate contexts. | This needs an application, API access, and a configured execution environment. Local `.codex/agents/*.toml` is not an Agents API deployment artifact. [Multi-agent](https://developers.openai.com/api/docs/guides/agents-api/multi-agent). |
| [Responses API multi-agent beta](https://developers.openai.com/api/docs/guides/responses-multi-agent) | A request can enable `multi_agent.enabled` and use hosted spawn/message/wait actions with separate agent contexts. | This is a distinct beta API integration, not Codex CLI configuration. It requires `responses_multi_agent=v1`; output item schemas may change. All agents share the tools configured on the API request. |

## Local loading and role configuration

Codex builds its instruction chain once per run: global `AGENTS.override.md` or `AGENTS.md`, then one instruction file per directory from project root to CWD. Within a directory, `AGENTS.override.md` wins over `AGENTS.md`; instructions closer to CWD appear later. Without a detected project root, Codex checks only CWD. The default combined limit is 32 KiB. Keep root [`AGENTS.md`](../../AGENTS.md) short and load task details only when relevant. [Official discovery order](https://learn.chatgpt.com/docs/agent-configuration/agents-md#how-codex-discovers-guidance).

Codex discovers this repository's Skills from `.agents/skills` along the CWD-to-repository-root path. It initially exposes each Skill's name and description. A generated delegate receives only names in `selected_skills` and must read each named `SKILL.md` itself or use a sourced excerpt in its task inputs. [Skill discovery and context cost](https://learn.chatgpt.com/docs/build-skills#where-codex-loads-local-skills).

Each project custom agent is a standalone TOML file in `.codex/agents/` with `name`, `description`, and `developer_instructions`. Custom agents can disable supported features; for example, read-only profiles disable apps, plugins, memories, and permission requests:

```toml
name = "scout"
description = "Investigate a bounded task and report evidence and a plan."
developer_instructions = "Research only. Do not edit files or delegate. Return a concise evidence-based plan."

[features]
apps = false
memories = false
plugins = false
request_permissions_tool = false
```

The core route uses Scout, Builder, Verifier, and Auditor. Generated optional reviewers (`code_reviewer`, `ui_ux_reviewer`, `security_reviewer`, `database_reviewer`, `code_optimizer`) are called only for a relevant risk or evidence need; they do not create a longer default route. The role file narrows selected features, while the parent session supplies the actual filesystem permission. Root supplies the exact diff plus visual or performance artifacts when needed. [Custom agents and context cost](https://learn.chatgpt.com/docs/agent-configuration/subagents).

Pass the [task packet](../../contracts/README.md) in each delegation. Include paths, revision or current workspace state, acceptance criteria, and expected result; do not assume the child has the main thread's accumulated conversation. Generated TOML embeds the canonical role text from `.agents/harness/agents/`. [Custom agent schema](https://learn.chatgpt.com/docs/agent-configuration/subagents#custom-agent-file-schema), [delegation prompts](https://learn.chatgpt.com/docs/agent-configuration/subagents#triggering-subagent-workflows).

Custom agents inherit the parent turn's permissions, sandbox, provider, and MCP servers. A role file cannot set `sandbox_mode` or `approval_policy` to narrow the parent. Before invoking Scout or a reviewer, put the **parent session** in read-only mode and inspect the effective child tools. Switch to a write-enabled parent session only for Builder, then return to read-only before verification. If the active client cannot establish that boundary, treat it as unverified and do not use the reviewer as a protected read-only role. [Sandbox inheritance](https://learn.chatgpt.com/docs/agent-configuration/subagents#approvals-and-sandbox-controls).

`[agents].enabled` is a parent-session setting, not a per-agent switch. Setting it to `false` disables multi-agent tools for the root too. Codex's custom-agent schema does not offer a role-local onward-delegation switch, so “do not delegate” remains an instruction and must not be described as runtime-enforced. The generated `features` restrictions disable selected tools, but MCP servers still come from the parent session and must be checked separately. [Custom-agent configuration](https://learn.chatgpt.com/docs/agent-configuration/subagents#custom-agent-file-schema), [configuration reference](https://learn.chatgpt.com/docs/config-file/config-reference).

In a source-harness smoke test on Windows with `codex-cli 0.155.0-alpha.16.3`, `code_reviewer` spawned in a separate context but its read-only shell command to display a file was blocked. File access in that profile is therefore not verified on this installation. Pass the exact diff or excerpt in the task packet, or provide a separately tested read-only file tool; do not grant write access just to make a reviewer read files.

The generated Codex files contain only custom-agent fields and supported feature restrictions. They do not attempt to set parent-only sandbox, approval, or multi-agent settings. The role instructions still forbid onward delegation, but the active client's tool inventory is the authority for whether that behavior is enforced.

Codex worktrees require a Git repository. Select the actual revision or checkout for Verifier so it sees Builder's changes. Worktrees isolate files, while a separate subagent thread supplies review independence. [Worktrees](https://learn.chatgpt.com/docs/environments/git-worktrees).

## Evidence and evaluation

Use `/agent` in an interactive CLI run to inspect subagent threads and confirm the selected role actually ran. Record commands, exit codes, changed paths, and the Verifier's independent findings. A structural validator can check TOML and paths but cannot prove permission enforcement or an independent review. [CLI subagent visibility](https://learn.chatgpt.com/docs/agent-configuration/subagents#managing-subagents).

For an Agents API application, [traces](https://developers.openai.com/api/docs/guides/agents-api/tracing) show model calls, tools, and delegated steps; use [trace grading, datasets, and eval runs](https://developers.openai.com/api/docs/guides/agent-evals) when measuring routing and verification over representative tasks. These cloud observability features do not establish that this local CLI adapter has passed a live test.
