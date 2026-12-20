## Deleting a branch

| Cond. | Expected                                                                                          | Status and test                                                                                             |
| ----- | ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| N     | A merged branch is deleted without losing anything, and its drafts stay. Offered in the settings. | covered: `executor/branch-merges.test.ts`, `api/projects/projects.test.ts`, `web/project-settings.test.tsx` |
| I     | The branch of an environment and the default one are refused.                                     | covered: `api/projects/projects.test.ts`, `executor/branch-merges.test.ts`                                  |
| P     | It is deleted on the remote first; a refusal is said in the window.                               | covered: `executor/branch-merges.test.ts`, `api/projects/projects.test.ts`, `web/project-settings.test.tsx` |
| C     | A branch that moved, here or on the server: 409, and no commit is lost.                           | covered: `executor/branch-merges.test.ts`, `api/projects/projects.test.ts`                                  |
| E     | The folders of its checks go with it, the others stay.                                            | covered: `executor/branch-merges.test.ts`                                                                   |
| S     | Commits no other branch has are listed first, and the name must be typed.                         | covered: `executor/branch-merges.test.ts`, `api/projects/projects.test.ts`, `web/project-settings.test.tsx` |
