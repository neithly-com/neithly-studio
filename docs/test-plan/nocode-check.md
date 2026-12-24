## `neithly-studio check`

| Cond. | Expected                                                                                                                                                                                       | Status                      |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| N     | On code with no problem: exit 0 and "no problem". An error (a workflow twice) is named with its file and line: exit 1. A warning is shown and does not fail. `--json` gives the same for a CI. | covered: `cli/main.test.ts` |
| B     | A project with no `apps/`, or with its code only in `node_modules`, has no problem.                                                                                                            | covered: `cli/main.test.ts` |
| I     | A folder that cannot be read: exit 2 with the reason.                                                                                                                                          | covered: `cli/main.test.ts` |
| D     | Nothing to depend on: the check reads files and never calls the network (the test gives a transport that throws).                                                                              | covered: `cli/main.test.ts` |
