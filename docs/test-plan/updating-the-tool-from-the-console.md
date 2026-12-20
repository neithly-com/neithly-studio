## Updating the tool from the console

`apps/api` (`/tool/update`) and the settings of the console (ADR 0046).

| Cond. | Expected                                                                                                                                                    | Status and test                                                      |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| N     | An admin asks, confirms, and the update starts and says its step. The route relays the status of the updater with its secret, and nothing it does not know. | covered: `api/tool/tool-update.test.ts`, `web/tool-version.test.tsx` |
| I     | A developer or a reader is refused (403) and the updater is not asked. Without updater: 503 on the start, and no button in the console.                     | covered: `api/tool/tool-update.test.ts`, `web/tool-version.test.tsx` |
| C     | A second update while one runs: 409.                                                                                                                        | covered: `api/tool/tool-update.test.ts`                              |
| D     | The updater does not answer: the status says so, the start answers 503. A failed update says the previous version runs again, with its backup.              | covered: `api/tool/tool-update.test.ts`, `web/tool-version.test.tsx` |
