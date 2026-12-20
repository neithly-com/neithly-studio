## Rights and data

| Cond. | Expected                                                                                   | Status and test                                     |
| ----- | ------------------------------------------------------------------------------------------ | --------------------------------------------------- |
| N     | A 5xx is logged as an error, a 4xx as a warning, a reading that finds nothing as debug.    | covered: `logger/index.test.ts`                     |
| B     | A refusal keeps its message, not its stack; a fault keeps everything.                      | covered: `logger/index.test.ts`                     |
| E     | An invalid environment is refused at start.                                                | covered: `env/index.test.ts`                        |
| E     | The tests and the end-to-end tests write in `app_test`, never in the development database. | CI only: only `app_test` is migrated there          |
| S     | The role `app_ro` cannot write. The access log keeps neither headers nor queries.          | covered: `db/roles.test.ts`, `logger/index.test.ts` |
