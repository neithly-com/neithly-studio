# The generated project

_In short: what the tool writes into your repository is an ordinary TypeScript monorepo that runs without the tool. A generator copies it from a base of files kept in the tool's own source, and adds the parts a project needs only when something asks for them. Your code is not locked in the tool: you can take the repository and leave at any time._

## Why your code is not locked in the tool

Many no-code tools keep your logic inside their own system. If you leave, you start again. Neithly Studio takes the opposite path: the _project_ is a git repository of normal files, and the tool is an editor, a runner and a monitor around it. The repository does sit on the tool's server, but nothing ties it there: you can copy it out, or keep a copy at your git host, at any time.

Three consequences follow:

- **Nothing in your applications calls the tool.** The tool calls them (through their admin API), never the other way round.
- **The platform has no workflow engine of its own for your projects.** Each generated project carries its own copy of the engine in `packages/workflow`, so a project can run alone (ADR 0056).
- **Your code is yours.** The files of the base, and the files the tool writes in your project, are under the BSD Zero Clause licence (`packages/generator/GENERATED-CODE-LICENSE`): use, copy and change them for any purpose.

## The generator

The **generator** (`packages/generator`) is a library, not a service. It takes a description of what a project should contain and returns the text of every file. Its raw material is the folder `packages/generator/base/`: a complete, working monorepo with placeholders such as `{{PROJECT_NAME}}` and `{{APP_NAME}}`.

When the tool updates the code it wrote earlier, it does a three-way merge: the version it generated before, the version in your project now, and the new version. Your edits stay, and only lines that both sides changed become conflicts.

### The core and the pieces

A project starts from a **core** and nothing else (ADR 0025). The core is what any empty TypeScript repository needs: the root `package.json`, `pnpm-workspace.yaml` (which lists the workspaces), `turbo.json` and `tsconfig.json`, the formatter and linter configuration, `.gitignore` and a README, plus `tooling/tsconfig`.

The rest comes in **pieces**. A piece is brought, as drafts, by the first part that needs it.

| Piece           | What it adds                                                                                                  | Brought by                                          | Needs                   |
| --------------- | ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- | ----------------------- |
| API             | `apps/<name>`, its admin module, `pnpm bootstrap`, `tooling/rspack-config`, `packages/logger`, `packages/env` | New application                                     | nothing                 |
| Database        | `packages/db`, PostgreSQL in `docker/compose.yaml`, the migrations                                            | The first table, or the engine                      | nothing                 |
| Engine          | `packages/workflow`, `packages/queue`, Valkey in `docker/compose.yaml`, the workflows module of each API      | The first workflow, event or function               | an API and the database |
| Signed-in users | people and roles in `packages/db`, the guard of the APIs                                                      | The first route that only a signed-in user may call | an API and the database |

A piece brings what it needs: the first workflow of an empty project therefore brings the engine, the database and an API.

## What a generated project looks like

![The folder tree of a generated project, with one line on the role of each folder.](figures/05-generated-tree.svg)

A project with an API, the database and the engine contains the following.

**`apps/<name>`** is a NestJS application. NestJS is a Node framework that organises a server into modules, controllers and injectable services. Its `src/` holds:

- `main.ts` and `server.ts`, which start the server on the port `PORT` (3000 by default) and connect the engine;
- `admin/`, the admin API, with its guard `AdminKeyGuard` that compares the `ADMIN_API_KEY` bearer token in constant time;
- `workflows/`, the glue between NestJS and the engine: the `@Workflow` decorator and the `WorkflowsModule`;
- a folder named `apps/` (inside the application's own `src/`, not to be confused with the root `apps/`): the code with which one application calls another, using the shared secret `APPS_SECRET`;
- `health/`, the `/health` route, which also reports a database or queue that is down;
- `database.ts`, `valkey.ts`, `migrate.ts`, `env.ts`: connections, the migration runner, and the typed environment variables.

The API also serves its own documentation page (see [security](08-security.md)).

**The admin API** is the contract with the tool: `/admin/v1` serves the description of the application (`meta`, `app`), workflows, runs and their steps, events, statistics, the tables and rows of the database, metrics, logs and variables, and a test mode in development. An API with no engine answers only the parts it has, and says which in `meta.features`.

**`packages/`** holds the code shared by the applications:

| Package    | What it is for                                                                                                                      |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `db`       | The Drizzle schema (one table per file in `src/tables/`), the client, the seed data and the migrations                              |
| `workflow` | The durable workflow engine, with its own tables in the PostgreSQL schema `wf` (see [workflows and runs](06-workflows-and-runs.md)) |
| `queue`    | BullMQ queues on Valkey: how the engine is woken up                                                                                 |
| `env`      | Typed environment variables, validated at startup                                                                                   |
| `logger`   | Structured logs that keep request headers and query strings out                                                                     |
| `<module>` | What several APIs share from one module of your workflows                                                                           |

**`tooling/`** holds the shared configuration: TypeScript presets, the Vitest test setup and the Rspack bundler configuration. **`scripts/bootstrap.ts`** is run by `pnpm bootstrap`: it writes the `.env` files with passwords of their own, starts the containers and applies the migrations, and when run again it keeps what exists. **`docker/compose.yaml`** declares PostgreSQL and Valkey for local work.

### Tests and CI

Each package and app has its own Vitest tests, run by Turborepo, a build tool that caches the result of each task: `pnpm turbo run lint typecheck test build`. The tests that need a database use one of their own, named like the development database with `_test`. When asked for, the generator also writes a CI file for GitHub (`.github/workflows/ci.yml`) or GitLab (`.gitlab-ci.yml`).

### The Dockerfile

Each API has `apps/<name>/Dockerfile`, built from the repository root, which produces a small image that runs as a non-root user. This image is what you deploy for Staging and Production. A build argument, `APP_COMMIT`, lets the admin API say which commit it runs.

## Conventions the tool reads

The tool reads your code without running it. It knows what a file is by the **end of its name**: `.workflow.ts`, `.event.ts`, `.table.ts`, `.function.ts`. A workflow must also be declared in a `*.module.ts`, and a table exported by `packages/db/src/schema.ts`. If you write files by hand and follow these conventions, the tool shows them as it shows its own.

## Leaving the tool

To leave:

1. Keep your remote repository, or download the code (a zip, without history) from the branch menu of the editor. A project with no remote has only one copy of its history, on the tool's server: add a remote before you rely on it.
2. Delete the project in the tool. Nothing in your applications calls it.
3. Optionally delete `apps/<app>/src/admin`. It stays closed without an `ADMIN_API_KEY`, so leaving it is harmless.

Your rows stay in your own databases. Those of Dev live on the tool's server, so export what you need first. The project's setup is already the standard one: `pnpm install`, `pnpm bootstrap`, `pnpm dev`.

## In the code

- `packages/generator/base/`: the base monorepo, and its `README.md`.
- `packages/generator/src/pieces.ts`, `starter.ts`, `monorepo.ts`: the pieces, the starter files, the assembly.
- `packages/generator/base/packages/workflow/README.md`: the engine, in depth.
- `packages/generator/GENERATED-CODE-LICENSE`: the licence of the generated code.
- `docs/user/guides/leave-the-tool.md`: the guide for people who leave.
- ADR 0016, 0025, 0056 and 0069 in `docs/decisions/`.
