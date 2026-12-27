## Publishing the packages of authors on npm (ADR 0098)

| Cond. | Expected                                                                                                           | Status                                                                                                             |
| ----- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| N     | A version npm lacks is published, the SDK first; one it has is left alone, so a run started again repeats nothing. | covered: `scripts/publish-npm.test.ts`                                                                             |
| B     | A package npm does not know is left to its owner with a warning: no workflow may create it.                        | covered: `scripts/publish-npm.test.ts`                                                                             |
| D     | npm that fails or answers something else for one package publishes none.                                           | covered: `scripts/publish-npm.test.ts`                                                                             |
| S     | The workflow holds no token, and the job that may publish installs no dependency.                                  | covered: `scripts/publish-npm.test.ts`                                                                             |
| E     | npm accepts the workflow as the publisher.                                                                         | not covered: only a publication from `main` tells, once the owner has published the first versions by hand (#1942) |
