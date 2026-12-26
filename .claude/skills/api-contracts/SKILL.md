---
name: api-contracts
description: Evolve requests, responses or messages across independently deployed producers and consumers, or design a new endpoint or event.
---

<!-- Generated from .agents/skills/api-contracts/SKILL.md. Do not edit. -->

# API and data contracts

1. **Find the source of truth** (schema, types or handler) and every consumer that can run at another version, including stored messages and mobile clients.
2. **Write the contract before the code.** Cover fields, types, required and nullable values, errors, limits and ordering. Follow the conventions of neighboring endpoints.
3. **Prefer additions.** Add an optional field or a new version. Renaming, removing, retyping, making a field required, or changing a default or error code breaks callers.
4. **Validate at the boundary.** Reject invalid input with the project's one error shape, and return only fields the caller may see.
5. **Bound lists and repeats.** Paginate with a stable order and a maximum size. Give a write that may be retried an idempotency key claimed atomically.
6. **Check both deployment orders** with real serialized values: old client with new server, and new client with old server.

To remove something, announce it, measure remaining use, move the consumers and then delete.

For optional fields, errors or cursors, use [contract examples](references/contract-examples.md).
