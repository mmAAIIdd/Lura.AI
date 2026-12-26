---
name: ui-ux-review
description: Review a rendered user flow for interaction, responsive layout, accessibility and visual quality.
---

<!-- Generated from .agents/skills/ui-ux-review/SKILL.md. Do not edit. -->

# UI/UX review

Review the running page, not the source. Follow the changed flow as a user would and check the state after each action that matters.

1. **Task.** Can a new user tell what the screen is for and finish the task without help? Is the main action the most visible one?
2. **States.** Empty, loading, error, success, no permission, one item, many items, long text. After an error the entered values remain and the message says how to fix it.
3. **Sizes.** About 360, 768 and 1280 px. Nothing overflows, overlaps or hides an action.
4. **Keyboard.** Every action is reachable in reading order with a visible focus. Closing a dialog or deleting a row leaves the focus somewhere sensible.
5. **Reading.** Text contrast is at least 4.5:1, and 3:1 for large text and control borders. Fields have labels, icon buttons have names, color is not the only signal, and targets are at least 24 px.
6. **Look.** Hierarchy, alignment and spacing are consistent. Compare with the project's design system, or with the template signs in the `frontend-design` Skill when it is installed.

A screenshot can support a layout finding but cannot establish focus order, keyboard behavior or screen reader announcements. For sticky controls, form recovery, touch gestures, navigation history or motion, use the matching [browser check](references/browser-checks.md).

For each finding give the action, viewport, observed result, effect on the user and the smallest fix, with the most harmful first. Separate a defect from a matter of taste. A reviewer with read-only tools uses the supplied evidence and names the exact interaction root needs to capture.
