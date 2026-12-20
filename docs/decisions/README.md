# Decisions

One record per decision: why things are as they are. A decision taken in a conversation, an issue or
a review is not settled until it is written here, in the pull request that applies it, or in a pull
request of its own when nothing is built yet.

## How to keep them up to date

- **A new decision** gets the next number: `NNNN-short-topic.md`, with a date and a status, then the
  context, the decision, what was rejected and the consequences. Add its line to the list below.
- **A decision that changes** revises its record, with a dated section, or gets a new record that
  says which points of the old one it replaces. The old one says, in its status, which record
  changes it. A record is never deleted while what it decided still stands in part.
- **The status** is one of: accepted (built or not, said beside it), set aside, replaced.
- **No names of people**: say what was decided, and when.
- A number missing from the list was never kept.

## The records

| Record                                                | Decision                                                        | Status                                      |
| ----------------------------------------------------- | --------------------------------------------------------------- | ------------------------------------------- |
| [0000](0000-stack-decisions.md)                       | The stack of the monorepo                                       | accepted, specified by later records        |
| [0001](0001-skiplibcheck.md)                          | `skipLibCheck` in the base preset                               | accepted                                    |
| [0002](0002-src-alias.md)                             | The `#src/*` alias in the React apps                            | accepted                                    |
| [0003](0003-package-policy.md)                        | Security policy for packages                                    | accepted                                    |
| [0004](0004-dependencies-of-bundled-apps.md)          | Dependencies of the apps bundled by Rspack                      | accepted                                    |
| [0005](0005-migrations.md)                            | Migrations of the database                                      | accepted                                    |
| [0007](0007-infrastructure-in-ci.md)                  | Postgres and Valkey in CI through the dev compose file          | accepted                                    |
| [0008](0008-vitest-and-decorators.md)                 | Vitest and the Nest decorators, without `unplugin-swc`          | accepted, to be watched                     |
| [0009](0009-native-node-scripts.md)                   | TypeScript scripts run by Node, without `tsx`                   | accepted                                    |
| [0010](0010-api-client.md)                            | Contract between the API and the front end                      | accepted                                    |
| 0012                                                  | Optional features of the template                               | replaced by 0037, removed                   |
| [0016](0016-durable-workflows.md)                     | Durable workflows                                               | accepted, changed by 0023 and 0056          |
| [0017](0017-applications.md)                          | The applications of a project in the tool                       | accepted, changed by 0022, 0025, 0032       |
| [0018](0018-run-filters.md)                           | Filtering runs                                                  | accepted                                    |
| [0019](0019-typescript-editor-and-repository.md)      | The editor: TypeScript as the only source, git as the reference | accepted, partly replaced by 0020           |
| [0020](0020-environments-executor-and-conventions.md) | Four environments, the executor and the conventions of the code | accepted, changed by 0021, 0023, 0034, 0054 |
| [0021](0021-single-image.md)                          | A single image to install the tool                              | accepted                                    |
| [0022](0022-application-registration-and-versions.md) | The registration of applications and the versions of workflows  | accepted                                    |
| [0023](0023-steps-as-methods.md)                      | Steps as methods: a workflow written in ordinary code           | accepted                                    |
| [0024](0024-data-through-the-admin-api.md)            | The data of a project, through its admin API                    | accepted                                    |
| [0025](0025-minimal-project.md)                       | A minimal project: applications and packages on demand          | accepted                                    |
| [0026](0026-run-statistics.md)                        | The statistics of the runs                                      | accepted                                    |
| [0027](0027-application-performance-and-logs.md)      | The performance and the logs of the applications                | accepted                                    |
| [0028](0028-actions-on-runs.md)                       | The actions on runs                                             | accepted                                    |
| [0029](0029-merge-requests-and-promotions.md)         | Merge requests and promotions                                   | replaced by 0048                            |
| [0030](0030-updating-the-code-of-the-tool.md)         | Updating the code of the tool in a project                      | accepted                                    |
| [0031](0031-one-run-at-a-time.md)                     | A workflow that runs one run at a time                          | accepted                                    |
| [0032](0032-application-kinds.md)                     | Kinds of application: a platform open to any language           | accepted, built in steps                    |
| [0033](0033-unconnected-applications.md)              | Applications not connected to the tool                          | accepted, built (#610)                      |
| [0034](0034-shared-dev-and-own-local.md)              | One Dev per project, each person's own Local, merged saves      | accepted, not built (#613)                  |
| [0035](0035-secondary-environments-set-aside.md)      | Secondary environments copied from a main one                   | set aside (#616)                            |
| [0036](0036-extensions.md)                            | Extensions: one format for whatever extends the tool            | accepted, partly built                      |
| [0037](0037-no-optional-features.md)                  | No optional features in the repository                          | accepted, done                              |
| [0038](0038-vocabulary-of-the-console.md)             | The vocabulary of the console                                   | accepted, applied                           |
| [0039](0039-accounts.md)                              | Accounts, sessions and roles                                    | accepted, built in steps (#569)             |
| [0040](0040-updating-the-tool.md)                     | Updating the tool itself: a published image, a version check    | accepted, built in steps                    |
| [0041](0041-api-routes.md)                            | API routes made of actions, protected by a key of the app       | accepted, access built (#557)               |
| [0042](0042-running-the-tests.md)                     | Running the tests of a project from the editor                  | accepted, API built (#564)                  |
| [0043](0043-missing-environment-variables.md)         | The variables an environment lacks: names only, never a value   | accepted                                    |
| [0044](0044-nocode-check-env.md)                      | `nocode check --env`: what a deployment would break             | accepted                                    |
| [0045](0045-routes-made-of-actions.md)                | The routes made of actions: their document and what they allow  | accepted                                    |
| [0046](0046-update-button.md)                         | The update button: an updater container beside the tool         | accepted, built                             |
| [0047](0047-shared-types.md)                          | The shared types: fields defined once, used by name             | accepted, started                           |
| [0048](0048-branch-merges.md)                         | Merging branches from the editor, without merge requests        | accepted, started                           |
| [0049](0049-request-counters.md)                      | A counter for the workflows run in the request                  | accepted, built                             |
| [0050](0050-mcp-server.md)                            | An MCP server for AI assistants, read only                      | accepted, started                           |
| [0051](0051-extensions-v2.md)                         | Extensions v2: one manifest, a JSON plan and a marketplace      | accepted (#762)                             |
| [0052](0052-editor-linter.md)                         | The project's linter in the editor                              | accepted, built                             |
| [0054](0054-desktop-application.md)                   | The desktop application: Electron around the console            | accepted, window and installers built       |
| [0056](0056-one-workflow-engine.md)                   | One workflow engine: the platform drops its own                 | accepted (#552)                             |

The design of the no-code platform, which these records complete, is in
[`docs/nocode/design.md`](../nocode/design.md).
