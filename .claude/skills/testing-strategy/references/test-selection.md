# Choosing checks for a change

| Fault to expose | Lowest useful test |
| --- | --- |
| Wrong branching in a pure rule | Unit test with inputs on both sides of the boundary |
| Validation or error mapping bypassed | Invoke the production request handler through its framework |
| Wrong database constraint or isolation behavior | Integration test with the target engine and independent operations |
| UI focus lost after a dialog closes | Browser interaction and active element assertion |

Each added case should fail for a plausible defect a neighboring case would miss. For example, a retry test that fails before committing only tests ordinary error handling. A retry after commit and before the caller receives success tests duplicate effects. Use fixed clocks or controlled failure points where they make the result repeatable.
