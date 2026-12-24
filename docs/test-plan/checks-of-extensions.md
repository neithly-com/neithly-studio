## Checks of an extension (ADR 0092)

| Cond. | Expected                                                                                                                                    | Status and test                                                 |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| N     | A file ending `.check.ts` in an extension is planned as `{ op: "check" }`, kept in the lock under `checks`, and imported by no application. | covered: `extensions/build.test.ts`, `extensions/apply.test.ts` |
| N     | `defineCheck` gives back a check that reads the project it is given and returns its problems.                                               | covered: `extension-sdk/nestjs.test.ts`                         |
| I     | A `check` operation on a file that does not end `.check.ts` is refused by the plan check.                                                   | covered: `extensions/plan.test.ts`                              |
| E     | A lock with a check is version 4, so that a tool from before refuses it instead of dropping the checks as it writes the file back.          | covered: `extensions/apply.test.ts`                             |
| B     | The executor runs each check with a time limit and keeps at most a bounded number of problems (#1686).                                      | covered: `executor/extension-checks.test.ts`                    |
| D     | A check that throws or times out is one problem of the project, not a failed list of problems (#1686).                                      | covered: `executor/extension-checks.test.ts`                    |
