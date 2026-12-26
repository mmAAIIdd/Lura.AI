---
name: testing-strategy
description: Build a feature or fix test-first and choose tests that catch distinct failures; also protects acceptance checks from being edited.
---

<!-- Generated from .agents/skills/testing-strategy/SKILL.md. Do not edit. -->

# Testing strategy

Work in short cycles, one behavior at a time:

1. Write one test for the next behavior through a public interface.
2. Run it. It must fail because the behavior is missing, not because of a typo or a setup error.
3. Write the least code that passes, then run the related tests.
4. Clean up while the tests stay green, then take the next behavior.

Test-first does not suit every change. For generated code, configuration or a throwaway prototype, name the check you use instead.

A useful test:

- Takes its expected value from the requirement or a worked example, never from the same calculation as the code.
- Survives a refactor that keeps the behavior. It does not assert private calls.
- Replaces only slow or external boundaries, with responses the real dependency can actually return.
- Covers the edge that would hurt: empty, limit, duplicate, denied, concurrent or failed halfway.

Do not delete, skip or loosen a failing test to finish a task. If the test is wrong, explain why and get that change reviewed separately.

For changes that cross layers, use [test selection](references/test-selection.md). Before granting writes around acceptance checks, use [acceptance boundary](references/acceptance-boundary.md).
