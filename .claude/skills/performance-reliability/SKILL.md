---
name: performance-reliability
description: Diagnose and improve slow code, pages, queries or services, resource saturation, retries and partial failures using measurements.
---

<!-- Generated from .agents/skills/performance-reliability/SKILL.md. Do not edit. -->

# Performance and reliability

1. **Define the target.** Name the operation, the metric (for example p95 latency, memory or query count), the current value and the goal.
2. **Measure a baseline** under realistic data and repeat it to see the variance. If you cannot measure, state that and make no speed claim.
3. **Find where time goes.** Use a profile, trace or query plan. Separate queue wait, processing and dependency time.
4. **Fix the largest cause.** Common ones are repeated queries in a loop, a missing index, unbounded results, sequential calls that could run together, oversized assets, and work repeated on every render.
5. **Compare under the same conditions**, and check that the results are still correct. Keep the change only if the gain exceeds the variance and justifies the complexity.

Add a cache only after the source is understood. Define its key, lifetime, invalidation and what happens when it is empty.

**Reliability.** Give each remote call a timeout. Retry only operations that are safe to repeat, with a limit, growing delay and jitter. Compare retry counts with request volume before blaming the dependency for a latency spike. Bound queues and concurrency.

For retries or partial side effects across systems, read [side effects and retries](references/side-effects-and-retries.md).
