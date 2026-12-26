# Skill activation

The installer defaults to `core`, the general engineering procedures. `web` adds visual design, interface implementation, UI review and Playwright. `database` adds schema design, migration, Supabase and PostgreSQL. Combine them with a comma, for example `--profile=web,database`, or use `--profile=all`. The installed `module.json` is the authoritative catalog for that profile. Do not select a Skill absent from it; a Skill never installs a service tool or permission.

Portable Skills live in `.agents/skills/`; Claude mirrors are generated. Root selects a Skill only when its task needs the procedure and names it in `selected_skills`. A delegate with a separate context must read `.agents/skills/<name>/SKILL.md` itself, or receive its relevant content explicitly when file access is unavailable. Generated role adapters do not preload Skills. Skill names in packets are constrained to safe folder names.

| Task signal | Skill |
| --- | --- |
| Unclear request, or work that needs several ordered tasks; `SPEC.md` for a large change | `planning` |
| Work is about to be reported as done, committed or handed off | `verification` |
| Failing GitHub Actions PR checks and logs | `gh-fix-ci` |
| Browser automation with the installed Playwright CLI | `playwright-cli` |
| Any new page, screen or widget, even a small one, or a redesign | `frontend-design` |
| Module boundary or behavior-preserving refactor needs a design | `architecture-design` |
| Observed failing check or runtime error | `debugging` |
| Auth, secrets, permissions, payment, destructive data, or explicit security review | `security-review` |
| New behavior or a fix is built test-first, or several failure modes need a test plan | `testing-strategy` |
| Caller-visible API or serialized payload changes | `api-contracts` |
| Durable schema/data migration | `data-migration` |
| Library or runtime version change | `dependency-upgrades` |
| Slow code path, page, query or service, or a reliability symptom | `performance-reliability` |
| Build, CI, deploy, or release behavior changes | `ci-release` |
| Public behavior or setup documentation changes | `documentation-change` |
| Building an app or site interface with layout, interaction, responsive behavior, or accessibility requirements | `interface-implementation` |
| Changed app or site interface needs visual, interaction, responsive, or accessibility review | `ui-ux-review` |
| Nontrivial diff needs independent static review beyond acceptance checks | `code-review` |
| Schema, query, index, or transaction design changes | `database-design` |
| A service has a concrete logging, metrics, tracing, or alerting gap | `service-observability` |

The installed stack library includes Supabase and PostgreSQL. Activate it only when the project uses that stack; root still owns routing and permissions. For PostgreSQL select `supabase-postgres-best-practices` alongside `database-design` or `data-migration` when needed. For Supabase also select `supabase`.

`.agents/harness/adapters/skills.lock.json` records upstream references, imported source hashes and adapted file hashes. Read-only roles do not execute SQL or install dependencies because a selected skill describes those actions. Root supplies external documentation and actual check artifacts when the role lacks those tools.

Select the skill that answers the next concrete question. A server fix can need debugging alone, a response shape change needs API contracts, and a backfill needs data migration. Add database design when a separate constraint, query, index or transaction decision remains. Testing strategy helps choose test layers when a domain skill's checks leave a gap. In the web profile, `frontend-design` guides open visual decisions, `interface-implementation` handles component behavior, and `ui-ux-review` checks the changed flow against rendered evidence. A fix to an existing modal's focus behavior can go straight to implementation.

Claude Code also has four commands that only the user can start: `/spec` interviews and writes `project-context/SPEC.md`, `/team` runs a task through Builder and Verifier, `/check` runs the project checks, and `/handoff` saves the state for the next chat. Their sources are in `.agents/harness/commands/`. In Codex or Gemini, ask for the same thing in words.

Read each selected entrypoint once. Use an entrypoint supplied in the task packet directly. Open a reference only for its named failure mode or decision. The autonomous Scout sees installed names and short descriptions, and root attaches only the selected entrypoints for Builder. Quick mode skips Skill selection for routine edits.

To edit a Skill, change the canonical folder, regenerate the Claude mirror with its resources, and validate links. Review upstream changes and refresh provenance when updating imported Skills.

`install.mjs --update` replaces installed Skills together with the catalog and the mirror. A Skill that the product edited is saved in `.agents/backup/` first.

Scout, Builder and Verifier already know their own role. Do not attach `verification` to a Verifier packet; it guides whoever reports completion.
