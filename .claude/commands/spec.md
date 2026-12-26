---
description: Interview the user and write project-context/SPEC.md before a large change
argument-hint: what you want to build
disable-model-invocation: true
---

<!-- Generated from .agents/harness/commands/spec.md. Do not edit. -->

Prepare a specification for: $ARGUMENTS

Do not write implementation code in this session.

1. Read `.agents/skills/planning/SKILL.md` and its `references/spec.md`. Read the affected code so that you do not ask what the repository already answers.
2. Interview the user in their language. Ask a few questions at a time, only about choices that change behavior, data, cost or security, and recommend an answer to each. Continue until you could write the specification without guessing.
3. Write `project-context/SPEC.md` using the outline in `references/spec.md`. If the file already describes unfinished work, ask before replacing it.
4. Show the user the acceptance criteria and the parts that are out of scope, and ask them to correct or approve.
5. Tell them to start a fresh session with `/team build project-context/SPEC.md`, so that the build begins with a clean context.
