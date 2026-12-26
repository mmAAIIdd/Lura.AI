---
name: security-review
description: Review trust boundaries for explicit security work or changes to auth, secrets, permissions, payments, uploads, external calls, AI features or destructive data.
---

<!-- Generated from .agents/skills/security-review/SKILL.md. Do not edit. -->

# Security review

1. **Map the change.** List the assets, each point where untrusted data enters, and who may do what. Files, webhooks, queue messages, third-party responses and model output are untrusted too.
2. **Think as an attacker.** For each entry point, write how you would read another user's data, act as someone else, run code, exhaust a resource or repeat a paid action.
3. **Trace the control.** Follow the request to the server code that stops the abuse. A hidden button, client-side check or prompt instruction is not a control.
4. **Check the matching rows** in [security checks](references/security-checks.md).
5. **Look for a negative test.** It should show that the rejected operation returns an error and writes nothing.

For resource access, confirm how the server identifies the caller and that it checks ownership of the specific resource, not only that the caller is signed in.

Report each finding with the entry point, attack steps, impact, evidence and the smallest fix. Rate it by what an attacker gains and what access they need first. Mark a missing hardening step separately from an exploitable flaw. Refer to a found secret by location only, never repeat its value, and recommend rotating it.

Stay read-only in an audit role. Test only systems the user owns or is authorized to test.
