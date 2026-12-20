## The statistics of the runs

ADR 0026.

| Cond. | Expected                                                                                                               | Status and test                                                                                                                                                         |
| ----- | ---------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| N     | Runs per interval, workflow and result; durations in p50, p95 and p99, waits removed; slowest steps; errors in groups. | covered: `generator/base/packages/workflow/src/admin.test.ts`, `generator/base/apps/api/src/admin/admin.test.ts`, `api/projects/projects.test.ts`, `web/local.test.tsx` |
| B     | 750 intervals and 50 lines at most. Messages that share their first 300 characters are one group.                      | covered: `generator/base/packages/workflow/src/admin.test.ts`, `generator/base/apps/api/src/admin/admin.test.ts`                                                        |
| I     | A period that is missing, empty or reversed, or an unknown interval: 400, and nothing is asked of the project.         | covered: `generator/base/packages/workflow/src/admin.test.ts`, `generator/base/apps/api/src/admin/admin.test.ts`, `api/projects/projects.test.ts`, `web/local.test.tsx` |
| E     | A project from before revision 8 is `outdated`; the witness project passes the contract.                               | covered: `generator/fixtures/admin-contract.test.ts`, `api/projects/projects.test.ts`                                                                                   |
| S     | The key is required; the period and the slugs are parameters.                                                          | covered: `generator/base/apps/api/src/admin/admin.test.ts`                                                                                                              |
