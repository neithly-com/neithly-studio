## Updating the tool from a container beside it

`apps/updater` (ADR 0046).

| Cond. | Expected                                                                                                                                                            | Status and test                                              |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| N     | A newer image: the tool stops, its volume is backed up, the new container takes its place and the old one is removed. The same image: nothing stops.                | covered: `updater/update.test.ts`                            |
| B     | The configuration of the new container keeps what the user gave and not what the old image set. Three backups are kept, the oldest go.                              | covered: `updater/update.test.ts`, `updater/backups.test.ts` |
| I     | A call without the secret is refused, a second update while one runs is refused (409).                                                                              | covered: `updater/server.test.ts`                            |
| D     | The pull or the backup fails: the old tool runs again, nothing replaced. The new version is not healthy, or not in time: the old one is put back, the backup named. | covered: `updater/update.test.ts`                            |
| X     | The old tool cannot be put back: the update says it is broken. A backup that stops halfway leaves no file counted as one.                                           | covered: `updater/update.test.ts`, `updater/backups.test.ts` |
| E     | The Docker Engine answers over its socket: reads, pulls with a failure said in the progress, stops, removes, streams an archive.                                    | covered: `updater/docker.test.ts`                            |
