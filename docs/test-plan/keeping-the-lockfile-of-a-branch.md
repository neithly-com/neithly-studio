## Keeping the lockfile of a branch

| Cond. | Expected                                                                                                                                                         | Status and test                                                       |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| N     | A commit that changes a `package.json` makes the lockfile again and commits it, before the migration, the checks and Dev.                                        | covered: `executor/lockfile.test.ts`, `api/projects/projects.test.ts` |
| N     | Once the lockfile is committed, the explorer and the files open read the branch again, without a reload.                                                         | covered: `web/lockfile.test.tsx`                                      |
| B     | Nothing to change: no commit. A project that ignores its lockfile gets none.                                                                                     | covered: `executor/lockfile.test.ts`                                  |
| I     | A missing branch: 404.                                                                                                                                           | covered: `executor/lockfile.test.ts`                                  |
| P     | A package that does not exist: the job fails, the branch does not move, and the editor says why.                                                                 | covered: `executor/lockfile.test.ts`, `web/lockfile.test.tsx`         |
| S     | A first lockfile is written when there is none. "Check" installs a draft of `package.json` without committing. The branch of a protected environment is refused. | covered: `executor/lockfile.test.ts`, `api/projects/projects.test.ts` |
