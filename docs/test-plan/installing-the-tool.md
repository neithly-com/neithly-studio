## Installing the tool

The single image (ADR 0021).

| Cond. | Expected                                                                                                                                | Status and test                                                  |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| N     | On an empty volume, the image makes its secrets and its database, then serves the page and the API.                                     | CI only: job `images`                                            |
| N     | A restart or an update keeps the projects, the repositories and the secrets.                                                            | manual                                                           |
| N     | A backup of the volume is restored on an empty one.                                                                                     | manual                                                           |
| B     | An older secrets file is completed without changing the others.                                                                         | covered: `supervisor/secrets.test.ts`                            |
| B     | The log says that new secrets were written.                                                                                             | manual                                                           |
| I     | A damaged secrets file stops the start, and none is made again.                                                                         | covered: `supervisor/secrets.test.ts`                            |
| P     | A service that stops starts again, after a longer and longer wait; the others go on.                                                    | covered: `supervisor/supervise.test.ts`                          |
| P     | The API, then Postgres, killed in the image, start again.                                                                               | manual                                                           |
| X     | The services stop in order, and one that hangs is killed after 8 s.                                                                     | covered: `supervisor/supervise.test.ts`                          |
| X     | `docker stop` ends cleanly.                                                                                                             | manual                                                           |
| E     | The users of the projects are made again with the owner of their folder. Without `SITE_ADDRESS`, the tool answers over http on port 80. | covered: `executor/helpers.test.ts`, `supervisor/config.test.ts` |
| E     | After an update in the image, a new project does not take the user of an old one.                                                       | manual                                                           |
| S     | Each service gets only the secrets it needs, never on a command line. An error in a database does not log its data.                     | covered: `supervisor/config.test.ts`                             |
| S     | From the user of a project, neither the secrets, nor the folders, nor the environment of the services can be read.                      | manual                                                           |
