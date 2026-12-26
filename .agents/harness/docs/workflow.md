# Workflow

Root owns user intent, criteria, routing, integration, final acceptance and state. Delegates report only to root. Root starts the agents itself and does not wait for the user to ask.

## Route

| Class | Route | Trigger |
| --- | --- | --- |
| Simple | Root | Local edit, or a small behavior change that is easy to undo |
| Normal | Root → Builders in parallel → Verifier | Several files, an unfamiliar contract, stored or deleted user data, or regression risk |
| High | Root → Builders in parallel → Verifier and one matching reviewer | Material architecture, security, auth, data, production or compatibility risk |

When a request leaves something undecided, root chooses, records the choice in `project-context/SPEC.md` and continues. It asks first only where a choice spends money, publishes data or cannot be undone. A review-only request goes to Verifier or the matching reviewer and never to Builder. Do not run roles ceremonially.

## Stages

1. **Discover.** Root reads the code. In large or unfamiliar code send `scout`, or several in parallel, each with its own question.
2. **Implement.** List the parts and the files that each one changes. First write what they share, such as types, a schema or an API contract. Then start one `builder` per independent part, all in one message, and give each its own files and the shared contract. Builders may work in one folder while their file lists do not overlap; otherwise use separate worktrees or run them in turn. Write a change that is a single part yourself.
3. **Check.** Run the project checks and fix what fails before anyone reviews.
4. **Verify.** Start the app when a criterion concerns what the user sees. Give a fresh `verifier` the criteria and the location of the change, without your conclusions. Attach `ui-ux-review` for a new or redesigned screen.
5. **Review the risk.** Choose one reviewer from the table below and run it at the same time as the verifier. Add a second only for a second, separate risk.
6. **Repair.** Fix the concrete failure. Then ask the same verifier to recheck only the failed criteria, which costs less than a new one. Repeat a risk review only when its boundary changed. Stop after two repair cycles and report what remains.
7. **Close.** Update `project-context/`, commit and push the current branch, and report each criterion, plus anything not checked.

| Risk in the change | Reviewer |
| --- | --- |
| Sign-in, permissions, secrets, payments, uploads, untrusted input | `security_reviewer` |
| Schema, query, transaction or migration | `database_reviewer` |
| Large or intricate diff | `code_reviewer` |
| Important page whose look and flow matter; pass screenshots | `ui_ux_reviewer` |
| Measured slowness; pass the baseline and target | `code_optimizer` |
| One change that crosses several of these boundaries | `auditor` |

## What to send

Plain text is enough for an interactive call: the goal, numbered criteria, changed paths with the revision or "uncommitted", the app URL, one or two Skill names, and what is out of scope. Point to files instead of pasting them. Leave out transcripts, secrets and your own verdict. Ask for one line of evidence per criterion and details only for failures.

Use the [JSON packets and Git guards](delegation.md) for the autonomous runtime or work that needs an auditable record.

## Model choice

Scout uses `haiku`, because it only finds and lists. Builder, Verifier and UI/UX Reviewer use `sonnet`. Auditor and the code, security, database and performance reviewers use `opus`, because a missed defect there costs more than the tokens, and they run rarely. Pass `model: opus` to Builder on the High route or after a failed repair. The names are in `adapters/manifest.json`. Gemini and Codex roles use the client's model.

## Automatic checks

In Claude Code, project hooks run `run-checks.mjs` when Builder stops and when a turn ends, but only if product files changed since the last passing run. A failure returns to the agent up to twice; after that the user sees the failure. See [hooks and limits](capabilities.md#lifecycle-hooks). In Codex and Gemini, root runs the same command itself.
