# Protecting an acceptance check

1. Name the implementation files and development tests Builder may edit. Name acceptance tests, fixtures, helpers, and command configuration separately.
2. Trace how each acceptance command reaches its assertions. For `npm run test`, include `package.json`, the test runner config, the invoked test files, and imported assertion helpers. Keep implementation imports editable unless they are themselves acceptance helpers.
3. Run acceptance checks from a baseline where those protected files are hashed. Deny Builder write/delete calls to them and compare hashes again before executing checks and before accepting results.
4. If the check fails after a legitimate implementation edit, send the failure back as evidence. Do not remove assertions, alter scripts, or accept a model's pass verdict over a failed or changed check.
5. A legitimate acceptance-test correction requires a separate reviewed change and a new baseline. Record why the old check was wrong and demonstrate that the replacement still fails on the known bad implementation.

Failure case: Builder changes `test.mjs` to `process.exit(0)` while the implementation still fails. A green command exit and a Verifier pass are insufficient; the protected hash mismatch stops acceptance.

Failure case: `package.json` changes `test` from `node test.mjs` to `node -e "process.exit(0)"`. Protecting only `test.mjs` misses the bypass; package scripts are acceptance configuration.

Failure case: an assertion imports `helpers/expected.mjs` and Builder edits that helper. Include the helper in the protected closure, or protect the whole acceptance directory.
