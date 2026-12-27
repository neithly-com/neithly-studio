## Keeping the cause of a failure the console handles another way

| Cond. | Expected                                                                                                                                                     | Status and test                            |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------ |
| N     | A failure that a screen turns into a notice, a fallback or "not complete" (formatter, search, keep or remove a module, sign out) is logged with its message. | covered: `web/src/lib/log-failure.test.ts` |
| I     | A thrown value that is not an `Error` is logged as text.                                                                                                     | covered: `web/src/lib/log-failure.test.ts` |
| S     | The object of the failure is never logged, only its message: it could carry a request body or a token.                                                       | covered: `web/src/lib/log-failure.test.ts` |
