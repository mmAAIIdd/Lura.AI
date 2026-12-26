---
name: database-design
description: Design schema constraints, queries, indexes, and transactions against actual access patterns.
---

<!-- Generated from .agents/skills/database-design/SKILL.md. Do not edit. -->

# Database design

Start from the rule that must always hold or the query that must be fast, with a realistic volume of reads and writes. Use the PostgreSQL specialist for PostgreSQL when it is installed.

- **Rules belong in the database.** Use types, `NOT NULL`, foreign keys, unique and check constraints. Two requests can both pass a check in application code. Confirm the tenant scope, how nulls behave, and whether the engine supports a conditional unique index. Handle the conflict where it surfaces.
- **Types.** Store money as an integer or exact decimal with its currency, and moments as UTC timestamps. Choose deletion behavior for every foreign key.
- **Access.** Limit every query to the caller or tenant, in the database itself where the platform supports row policies. Pass values as parameters.
- **Updates.** A write based on an earlier read can erase a newer change. Prefer one conditional statement, for example decrement stock only where enough remains, and check how many rows changed. For a rule that spans rows, test the chosen lock or isolation level in the real engine.
- **Transactions.** Keep them short, with no network call inside, and take locks in one order.
- **Queries.** Select the columns you need, paginate with a stable order, and fetch related rows together instead of once per item.
- **Indexes.** Add one for a real filter, join or sort. Compare plans with realistic values and row counts: rows read against rows returned. Weigh the write cost, and remove an index that another one covers. A plan that runs the statement must be safe for the target environment.

Test the rejected case and two competing writes, not only the successful one. If existing data must change shape, use the `data-migration` Skill.
