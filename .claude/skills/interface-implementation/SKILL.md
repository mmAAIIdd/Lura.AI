---
name: interface-implementation
description: Implement layouts and interactions using the project's components, states, and accessibility patterns.
---

<!-- Generated from .agents/skills/interface-implementation/SKILL.md. Do not edit. -->

# Interface implementation

1. Map the user's action to every state it can reach: empty, loading, partial, error, success and no permission. Include the way back from each error.
2. Reuse the project's components, tokens and spacing. Add a component only when none fits.
3. Use native elements first: a button for an action, a link for navigation, a label for each field. Keep focus visible and in reading order, and do not signal meaning by color alone.
4. Keep one source of truth. Derive values instead of copying state, and put shareable state such as filters in the URL.
5. Reserve space for late content, and test with long text, many items and none.
6. Open the result at a narrow and a wide layout, complete the task with the keyboard, and check the console for errors.

For dialogs, async forms, search or filters, use [interaction patterns](references/interaction-patterns.md). Report gaps in browser evidence.
