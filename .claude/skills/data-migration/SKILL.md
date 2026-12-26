---
name: data-migration
description: Migrate existing durable data when deployed versions overlap, backfills may restart, or recovery matters.
---

<!-- Generated from .agents/skills/data-migration/SKILL.md. Do not edit. -->

# Data migration

Identify the target, the schema versions and everything that writes to the data. Never run a migration against shared or production data without the user's authorization.

1. **Expand.** Add the new shape next to the old one so that both versions of the code work. Keep old writers represented through compatible writes or a catch-up pass, and decide when the old shape stops accepting changes. Check how long each statement locks the table at the real size.
2. **Backfill.** Work in bounded batches with a stable progress key; an offset into a shrinking set skips rows. Define what happens if a batch commits and the job stops before it records progress. Guard each update, for example on the destination still being empty, so that a retry keeps newer values.
3. **Compare.** Before reads switch, compare old and new data and look for rows that still qualify.
4. **Switch, then contract.** Move the reads, watch, then remove the old shape once nothing reads or writes it. State the last safe rollback point and the recovery path after it.

Rehearse on a disposable copy: a restart in the middle, dirty old rows, and writes between batches. Where loss would matter, prove that a backup or a retained copy restores the old data.
