## Comparing and merging two branches

ADR 0029, stage 1: in the bare repository, without checking files out.

| Cond. | Expected                                                                                                                                                                    | Status and test                                   |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| N     | The comparison lists commits, files and migrations, and what the merge would do; The merge moves the target, or makes a merge commit; the target is pushed, never by force. | covered: `executor/branch-merges.test.ts`         |
| B     | 250 commits and 1,000 files at most, with the totals.                                                                                                                       | covered: `executor/branch-merges.test.ts`         |
| I     | A branch with itself: 400; a missing source: 404; a conflict: 409 with its files, and nothing written.                                                                      | covered: `executor/branch-merges.test.ts`         |
| P     | A push the server refuses puts the target back, with what it said.                                                                                                          | covered: `executor/branch-merges.test.ts`         |
| C     | A branch that moved, here or on the server: 409, and nothing is merged.                                                                                                     | covered: `executor/branch-merges.test.ts`         |
| N     | The dialog warns, in amber, that the checks of the branch failed or that a migration does not apply, and the button reads « Merge anyway »; nothing is refused.             | covered: `web/branch-merge.test.tsx`              |
| N     | A merge made says so, and Dev is read again at once.                                                                                                                        | covered: `web/branch-merge.test.tsx`              |
| N     | The branch proposed to merge into is that of Dev, from Dev that of Staging, else the default one, the first of the list only when none can be.                              | covered: `web/branch-merge.test.tsx`              |
| N     | A merge that brings a package.json or a table has the lockfile and the migration of the target written, before its checks and Dev; not on a protected branch.               | covered: `api/projects/projects.test.ts` (G6, G7) |
