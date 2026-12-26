# Contract changes

- **Fields and enums.** Test an old request against the new server and new readers against payloads already stored or produced by old servers. Distinguish absent, null, zero and empty where the contract does. New enum values can break exhaustive consumers even when the field is optional.
- **Errors.** Trace what callers branch on (status, error code, or field). Assert those values at the wire boundary, including error paths that preserve a legacy shape. Record external consumers you cannot verify.
- **Cursor pagination.** Use a total order with a stable tie-breaker. Encode the ordering tuple in the cursor and apply the same tuple comparison in the next-page query, including each column's sort direction. Advance after the last returned row. Verify a tie across a page boundary and the terminal page.
