# Capabilities and lifecycle hooks

## Mode capability matrix

| Mode | Files | Shell/checks | Browser | Database | Rendering | Delegation | Permission boundary |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Native Codex | Client-dependent | Client-dependent | Client-dependent | Client-dependent | Client-dependent | Native subagents when enabled | Parent sandbox and actual tool inventory; role text cannot narrow either |
| Native Claude | Configured Read/Edit/Write tools | Builder Bash when allowed | Only if separately connected | Only if separately connected | Only if separately connected | Native agents when supported | Client permissions and configured tool allowlist |
| Native Gemini | Configured file tools | Builder shell when allowed | Only if separately connected | Only if separately connected | Only if separately connected | Native agents when supported | Client permissions and configured tool allowlist |
| Autonomous Codex runtime | Dedicated scoped MCP file server | Root runs configured setup/checks; model shell disabled | None | None | None | Root starts separate Codex processes; children cannot delegate | File server, read-only/workspace-write sandbox, root fingerprints and acceptance gate |

Native capability cells describe possible client workflows, not a promise that the current session has those tools. Run [the native smoke check](native-smoke.md) after installing a profile or changing client permissions. A skill is instructions and resource files; installing it adds no browser, database, rendering, shell tool, or permission. The autonomous executable supports Codex only; Claude and Gemini adapters are native client configurations. `harness.mjs doctor` checks local Node, Git, Codex and authentication prerequisites; run setup and checks in a disposable worktree to confirm project-specific executables and services before relying on them.

The packet names requested capabilities; the native provider configuration is the actual boundary. `read`, `search`, `diff`, `edit`, `execute_checks`, and `external_read` are the portable capability names. None includes delegation for a subagent.

| Role | Capabilities | Ownership |
| --- | --- | --- |
| Scout | read, search, diff, optional external_read | Discovery only |
| Builder | read, search, diff, edit, execute_checks | Assigned implementation paths and tests |
| Verifier | read, search, diff; execute_checks in Claude Code | Independent review of actual files and diff, project checks, and the running app; no implementation writes |
| Auditor | read, search, diff, optional external_read | High-risk boundary review, no writes |
| Code Reviewer | read, search, diff | Optional correctness and maintainability review; no writes |
| UI/UX Reviewer | read, search, diff | Optional visual and interaction review of supplied artifacts; no writes |
| Security Reviewer | read, search, diff | Optional focused trust-boundary review; no writes |
| Database Reviewer | read, search, diff | Optional schema, query, and migration review; no writes |
| Code Optimizer | read, search, diff | Optional analysis against measured baseline and target; no writes |

Root chooses the route and integration scope. Native adapters must use explicit tool allowlists where supported; `*` is forbidden for read-only roles. Shell tools can mutate even when the role says read-only, so use sandbox/worktree isolation and user/admin policies where necessary. Do not run root with unrestricted bypass permissions and assume child restrictions survive. Hooks are supplements, never the only access control. External writes, production changes, destructive operations, and credential changes still require actual authorization.

`diff` means inspecting a supplied patch or revision through a read-only provider capability. It does not imply shell access. Scout, Verifier, and Auditor receive a diff artifact when their native tool list cannot produce one. Root runs meaningful checks outside Builder's context and passes raw command output, exit status, and revision to Verifier. Checks with side effects require an isolated checkout or sandbox. If root cannot run a check, record that limit instead of claiming a pass.

On Codex, every subagent inherits the parent session's sandbox and permissions; a custom role cannot narrow them. Put the parent in read-only mode before delegating to Scout, Verifier, Auditor, or a specialist, and inspect the actual child tool inventory, including inherited MCP servers. The generated profile disables apps, plugins, memories, and permission requests for read-only roles, but that does not constrain MCP tools or replace the parent sandbox. Shell-based file inspection may still be unavailable; if so, include sourced file excerpts or the exact diff in the packet and report that coverage limit. Claude and Gemini read-only adapters expose explicit file-reading tools and omit shell tools.

Codex custom-agent files do not provide a role-local switch for onward delegation. The no-delegation rule is instruction-only in Codex; do not claim it is enforced unless the active runtime's tool inventory proves that. The global `[agents].enabled = false` switch also disables delegation for the root session and is not emitted in role files.

The optional specialists also receive the exact revision or diff and relevant artifacts in their packets. Claude and Gemini specialist profiles omit shell, browser, database, and write tools; Codex relies on the parent session's read-only sandbox and may expose shell-based inspection. UI/UX review needs supplied rendered states; performance review needs baseline measurements. Missing evidence is a coverage limit, not a passing result. Root decides when to invoke a specialist and remains responsible for integrating findings.

## Keep secrets from native clients

Tool allowlists limit what a role can do, not which files it can read. The installer therefore protects secrets in four places:

- `.claude/settings.json` denies reading `.env`, `.env.*`, private keys, `.npmrc` and `secrets/`. `.env.example` stays readable.
- `hook-guard.mjs` denies shell commands that read, copy or commit an `.env` file.
- `.gitignore` receives `.env`, `.env.*` and `!.env.example` when they are missing.
- `run-checks.mjs` fails when Git tracks a secret file or a file that contains a recognizable key.

Codex and Gemini use only the last two. No rule stops every command a shell can run, and a program the agent starts can still load `.env`. Keep production credentials out of the development checkout.

## Lifecycle hooks

The installer merges these Claude Code hooks into the product's `.claude/settings.json` and keeps the entries that are already there. Claude Code runs them after the user trusts the folder. They need Node on `PATH`.

| Event | Script | Effect |
| --- | --- | --- |
| `PreToolUse` for Bash and PowerShell | `hook-guard.mjs` | Denies secret reads and disallowed Verifier commands. Asks the user before a recursive delete, forced push, discarded work, dropped table or package publication. |
| `SessionStart` | `hook-checks.mjs` | Gives the agent the product file list, the checks and `HANDOFF.md`, so it does not collect them with separate calls. Records the state of product files, so that a turn without changes runs nothing. |
| `Stop`, and `SubagentStop` for Builder | `hook-checks.mjs` | Runs the project checks after a change. When several Builders run in the background, the last one to finish runs them. Returns a failure to the agent up to twice, then shows it to the user. |

The guard recognizes the usual form of a command. A script, an alias or an unusual quoting can pass it, so it supplements permissions and never replaces them. If the hook itself fails, Claude Code shows a notice and continues; a missing Node must not block every command.

### Project checks

`.agents/checks.json` belongs to the product. With `"checks": "auto"` the runner finds `lint`, `typecheck`, `test` and `build` in `package.json`, a configured pytest, or, for a site without `package.json`, checks script syntax and local file references. To choose the commands yourself:

```json
{
  "version": 1,
  "setup": ["npm ci"],
  "checks": [
    { "name": "test", "command": "npm test", "timeout_seconds": 120 },
    { "name": "e2e", "command": "npm run e2e", "timeout_seconds": 900, "on": ["ci"] }
  ]
}
```

`on` accepts `stop` and `ci`; both apply by default. Keep slow suites in `ci`. `setup` runs only in CI. The hook executes these commands without a prompt, so Claude Code asks the user before an agent edits `.agents/checks.json` or `.agents/harness/`. A change to a `package.json` script is not intercepted; review it in the diff.

`.github/workflows/agent-checks.yml` runs the same checks on every push and pull request. Existing workflows stay as they are.

### Optional sandbox and MCP

`--sandbox` writes `"sandbox": { "enabled": true }`, which isolates shell commands on macOS, Linux and WSL2. Claude Code has no sandbox on native Windows. See [Claude Code sandboxing](https://code.claude.com/docs/en/sandboxing).

`--mcp=playwright,supabase` adds the named servers to `.mcp.json`; Claude Code asks for approval before it starts them. Connect a server only when the project uses it, because each one adds tools to the context. Prefer an installed command-line tool such as `gh` or `playwright-cli`. The Supabase entry is read-only.

Gemini and Codex hooks are not configured. Their events and trust rules differ and need their own tests.
