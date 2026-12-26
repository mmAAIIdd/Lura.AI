---
name: architecture-design
description: Design module boundaries, compatibility and safe refactoring when an architectural contract changes; skip for local edits.
---

<!-- Generated from .agents/skills/architecture-design/SKILL.md. Do not edit. -->

# Architecture design

1. State the problem in terms of today's code: which change is hard, slow or unsafe, and where. Read the callers before proposing a boundary.
2. Fix the constraints: required behavior, data ownership, scale that is known, and what must not change.
3. Compare two or three real options, including the smallest change. For each, give what it makes easy, what it makes hard, and how to undo it.
4. Prefer a small interface that hides much. Keep one owner for each piece of data, and point dependencies in one direction. Add an abstraction when a second real use exists, not for a possible one.
5. Trace one normal and one failing request through the chosen design.
6. Return the decision, affected files, ordered steps, verification points and risks. Root records a lasting choice and its reason in `project-context/DECISIONS.md`.

**Refactoring.** Name the behavior that must stay the same and cover it with checks before moving code. Separate moves from behavior changes, keep every step passing, and do not claim equivalence from a build alone.

Do not invent product requirements or redesign unrelated modules.
