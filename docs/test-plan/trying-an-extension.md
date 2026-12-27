## Trying an extension in a test project (ADR 0105)

| Cond. | Expected                                                                                                                                                                      | Status and test                                                                                          |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| N     | `extension dev` makes the test project once, installs the extension in it as the tool does, and keeps it out of git.                                                          | covered: `cli/dev.test.ts`                                                                               |
| N     | A saved file is installed again in the project without installing the packages again.                                                                                         | covered: `cli/dev.test.ts`                                                                               |
| I     | `--set` names a boolean or a choice of the extension, with a value it accepts.                                                                                                | covered: `cli/dev.test.ts`                                                                               |
| I     | A mistake in `extension.ts` is told with its file and its line.                                                                                                               | covered: `cli/dev.test.ts`                                                                               |
| D     | An extension it requires that is not beside it nor given with `--with` is refused with the way to give it.                                                                    | covered: `cli/dev.test.ts`                                                                               |
| S     | The preview, `check` and `build` never read the test project: its packages would be taken for the extension's files.                                                          | covered: `cli/dev.test.ts`                                                                               |
| D     | A bootstrap that fails is told, and tried again the next time (the `.env` of the API is missing).                                                                             | covered: `cli/dev.test.ts`                                                                               |
| D     | Two folders with the id it requires are refused, naming the way out (`--with`); one folder both beside it and given with `--with` is one.                                     | covered: `cli/dev.test.ts`                                                                               |
| X     | Ctrl+C stops the server of the test project and the watchers; saves in a burst install once, one after the other.                                                             | not covered: needs a real terminal and pnpm, tried by hand                                               |
| E     | Without `pnpm` on the machine, or without the network, the command says which step failed.                                                                                    | not covered: the commands are faked in the tests                                                         |
| N     | An extension with tables runs on a database started for it, its tables are made once and again only when `packages/db` changes, and the database is stopped with the command. | covered: `cli/dev.test.ts`                                                                               |
| N     | An extension with an event or a workflow has a test project with the engine, for `dev` and for `check`; one made before says to delete it.                                    | covered: `cli/dev-pieces.test.ts`                                                                        |
| D     | Without a Valkey, `dev` says how to start one before it makes the project, and never shows the password of its address; `check` needs none.                                   | covered: `cli/dev-pieces.test.ts`                                                                        |
| N     | The roles are those of `docker/postgres/init`, the `.env` files carry the database and fresh keys, a free port is taken when the first is used.                               | covered: `cli/dev-database.test.ts`                                                                      |
| D     | Tables that cannot be made are told with what the tool said, and the command stops.                                                                                           | covered: `cli/dev.test.ts`                                                                               |
| E     | Postgres 18.6 starts from the fetched binaries, the roles are made, and `uuidv7()` and the read-only role work.                                                               | covered: tried by hand in a cloud session (Linux, as root through `nobody`); Windows and macOS not tried |

## Checking an extension in three levels (ADR 0107)

| Cond. | Expected                                                                                                              | Status                                           |
| ----- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| N     | `extension check` says each level by name and passes the three in order; `--level` runs one only.                     | covered: `cli/check-extension.test.ts`           |
| I     | A level that fails stops the next ones, which are told as not run.                                                    | covered: `cli/check-extension.test.ts`           |
| I     | A failure of the build names the file and the line of the extension and what to do.                                   | covered: `cli/check-extension.test.ts`           |
| D     | An extension without a `test` script says there is nothing to run, and passes.                                        | covered: `cli/check-extension.test.ts`           |
| N     | An extension with tables has its tables made on a database and its migration made, and the database is stopped after. | covered: `cli/check-extension.test.ts`           |
| E     | Levels 2 and 3 without `pnpm` or the network say which command failed.                                                | not covered: the commands are faked in the tests |

## Guide to write an extension (#1863)

| Cond. | Expected                                                                                                                             | Status and tests                                    |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------- |
| N     | Each code example of the guide, in English and in French, is the file of `fixtures/guide` that `typecheck` compiles against the SDK. | covered: `extension-sdk/src/guide-examples.test.ts` |
| I     | An example edited in a page alone, without its file, fails.                                                                          | covered: `extension-sdk/src/guide-examples.test.ts` |
| E     | The first steps of the guide (`init`, then `check`, for each model) run in the CI.                                                   | covered: `scripts/npm-packages.ts`                  |

## Publishing an extension in one command (ADR 0108)

| Cond. | Expected                                                                                                                                                                                                 | Status                                                             |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| N     | `extension publish` shows the plan, asks, then tags, makes the release and opens the pull request to the registry.                                                                                       | covered: `cli/publish.test.ts`                                     |
| I     | Nothing is written when the check fails, when files are not committed, a commit is not pushed, the version is released, the tag is on another commit, `gh` is not signed in or the remote is not GitHub. | covered: `cli/publish.test.ts`                                     |
| I     | An answer of no, and `--dry-run`, write nothing; `--yes` does not ask.                                                                                                                                   | covered: `cli/publish.test.ts`                                     |
| X     | A run that stopped goes on: the tag pushed and the entry listed are kept, a failing step says to run it again.                                                                                           | covered: `cli/publish.test.ts`                                     |
| E     | `git` or `gh` missing from the machine says which command failed.                                                                                                                                        | not covered: the commands are faked in the tests                   |
| S     | The tool holds no token: it only runs the `git` and `gh` of the author.                                                                                                                                  | covered by design (ADR 0108)                                       |
| N     | A real publication to a real repository and registry.                                                                                                                                                    | not covered: nothing is published by the tests; tried by the owner |

## The guide tried by an author with only the documentation

| Cond. | Expected                                                                                                                                      | Status and tests                                                                                                                          |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| N     | A folder made by `init`, whatever the model, has `drizzle-orm`, so the table of the guide type-checks without a step the guide does not name. | covered: `cli/src/init.test.ts`                                                                                                           |
| E     | The guide names what `check` and `dev` need (pnpm, the hosts), how to install before npm, and what `init` writes.                             | not covered: read by the author trial of 27 Dec; a sandbox without `unofficial-builds.nodejs.org` could not run level 2 and `dev` (#2083) |

## The schema of a project without a table (#2115)

| Cond. | Expected                                                                                                                     | Status and tests                                |
| ----- | ---------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| N     | The first extension with a table takes the empty export out of `packages/db/src/schema.ts`: the project passes its own lint. | covered: `extensions/src/schema-export.test.ts` |

## The events a tested extension sends (#1858)

| Cond. | Expected                                                                                                      | Status and tests                                    |
| ----- | ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| N     | The events the routes sent are read in `app.events`, in order, with their content as the event says it.       | covered: `extension-sdk/src/test-extension.test.ts` |
| I     | A call a route refuses (input not valid) sends no event; `app.as(user)` shares the events of its application. | covered: `extension-sdk/src/test-extension.test.ts` |
