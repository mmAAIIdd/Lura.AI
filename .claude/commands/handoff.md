---
description: Save the current state so that another chat or client can continue
disable-model-invocation: true
---

<!-- Generated from .agents/harness/commands/handoff.md. Do not edit. -->

Prepare this project for a new session.

1. Compare the working files with what `project-context/HANDOFF.md` says now. Trust the files.
2. Replace `HANDOFF.md` with the working revision or path, the result and how it was verified, unfinished work, and the next action. Leave out secrets and conversation history.
3. Add finished behavior changes to `CHANGES.md` and lasting choices to `DECISIONS.md`. Update `PROJECT.md` if an entrypoint or check command changed.
4. Show the user the new `HANDOFF.md` and the sentence to start the next chat with: "Continue from HANDOFF.md", in their language.
