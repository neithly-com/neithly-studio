# The console, the API and the execution server

_In short: three applications do the work. The console is what you see in the browser; the API is the one door the console uses and the only part that writes to the tool's database; the execution server is the only part that touches your code. The browser calls the API, the API calls the execution server, and never the other way round._

## Three apps, three jobs

The tool's own source code is a monorepo (several applications and packages in one git repository), as is each project it generates; here the word means the tool's. Three of its apps matter for how the tool works.

### The console

`apps/web` is a **single-page application** (SPA): a web application that loads once and then changes its screens without reloading the page. It is written with React and built with Vite. It shows the projects, the editor, the runs and the settings, in English and in French, and the interface is dark by default. Caddy serves its files, as the previous chapter explains.

The console holds no secret of the tool and no data of its own, apart from your preferences. In the desktop application, it also holds the key of Local. Everything else is asked of the API.

### The API

`apps/api` is a NestJS server. NestJS is a Node.js framework that organises a server in modules, controllers (the routes) and services (the logic). The API:

- knows the **accounts and their sessions**: you sign in, and the browser keeps a session cookie, `neithly_studio_session`, which scripts on the page cannot read;
- knows the **projects, applications and environments**: for each environment, the address of each application and its admin key, sealed;
- keeps the **drafts** of the editor, the settings, and who signed each commit;
- asks the execution server for everything about the code of a project;
- reads the environments (Dev, Staging, Production) through their admin API.

It is **the only app that writes to the tool's PostgreSQL**. The execution server keeps its own files on disk, but the data of the tool goes through the API.

It also has to say no. It checks the account's rights on every call, refuses a request made under a host name it does not know (`ALLOWED_HOSTS`, [chapter 2](02-the-single-image.md)), and keeps the keys of the environments and the token of a project's git remote sealed, so that no answer and no log holds one.

### The execution server

`apps/executor` is a second NestJS server. It is called "execution server" because it is the only part that runs, or reads, the code of the users' projects. It holds:

- **one bare git repository per project** (a repository with the history and no checked-out files), in `/data/workspaces`;
- the **jobs** of a branch: checks (types, lint, build), tests, migrations, the lockfile (the file that fixes the exact versions of the packages). A job starts in the background, the server answers at once, and the console follows the job;
- **Dev**: it builds the `dev` branch and runs each API with its own database and Valkey user;
- the **language servers** of the editor (see below);
- the **tools** that an extension's kind of application needs, installed once for everybody.

Each project has a system user of its own. Its commands run as that user, in a folder closed to the others, and with no password of the tool.

> **Note** The code of your projects never runs inside the API. The API only asks; the execution server acts, as the project's user.

## Who may call whom

![Who calls whom in the tool, with the credential each call carries.](figures/03-who-calls-whom.svg)

| From                | To                       | Credential                                                                                                                                |
| ------------------- | ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Browser             | API                      | The session cookie, over `/api`. People and tools that are not a browser (the command line, the MCP server) use an API key of an account. |
| API                 | Execution server         | `EXECUTOR_SECRET`, as a bearer token in the `Authorization` header.                                                                       |
| API                 | PostgreSQL and Valkey    | Its own role and user.                                                                                                                    |
| Execution server    | PostgreSQL and Valkey    | A role and a user of its own, which may only make the databases and users of Dev.                                                         |
| API                 | Dev, Staging, Production | The admin key of that environment.                                                                                                        |
| Desktop application | Local                    | The key of Local, kept by the application, straight to your machine.                                                                      |

### The execution server's door

The execution server listens on `127.0.0.1:3200` only. Every route, except its health check, requires the secret, which it compares in constant time (so the time taken does not give a wrong guess away). Without a secret configured, it refuses everything.

The routes are a **closed list**. Each does one named thing: read the tree or a file, commit, merge, start a job, search, check a remote, run a migration check, and so on. There is no route that runs a command someone sends. If the API is ever compromised, it can still only ask for what the list offers.

### The API is the only door

The browser never talks to the execution server, to PostgreSQL or to Valkey. That is why the API holds the rights checks: there is no other way in.

### Local is the exception

Local is the project on your own machine, run by the desktop application (chapter 9). Only the desktop application can read it: it holds the key of Local and reads it straight from your machine, with the same reader (`packages/environment-reader`) that the API uses for the other environments. Neither the key nor the data goes through the tool's server. In a plain browser, Local is greyed.

## The editor's language server

When you open a TypeScript file in the editor, you get errors and completions as you type. They come from a **language server**: a program that reads the project and answers an editor's questions over a standard protocol. It is the project's own TypeScript, started on its installed packages.

The language server runs in the execution server, because it needs the project's files. The editor reaches it through a **WebSocket**, a connection that stays open so that messages can go both ways. The API relays it:

1. the browser opens a WebSocket on the API;
2. the API checks the session, the right to read the project, and that the request comes from the console itself;
3. it opens a second WebSocket to the execution server, with the secret, and passes messages in both directions.

## The generated API client

The console never writes the address of a route by hand. It uses a client that a tool, **orval**, generates from the API's description.

1. The API describes itself in an **OpenAPI** document (a standard format that lists the routes, their inputs and their answers). A build step writes it to `apps/api/openapi.json`; this file is not versioned.
2. orval reads it and writes the client into `apps/web/src/api/generated`, with one hook for each route (a hook is a function that fetches the data and keeps the screen up to date, through React Query, a data-fetching library). The name of a hook comes from the name of the method in the controller, so these names are unique across the whole API.
3. The client goes through one function of the console, `apps/web/src/api/fetch.ts`. It throws an error on any answer that is not a success, so that a failed request can never be shown as an empty list. For Local, it answers the calls itself from the application's own reading instead of sending them to the API.

If an API route changes, the generated client changes with it, and the console no longer compiles where it used the old shape. You never edit the generated folder.

## The queue

Valkey and BullMQ (a job queue built on Valkey) wake the workflow engine up. The engine is not in the tool: it is in each generated project, and its runs are in the database of that project's environment.

So the tool's own API hardly uses Valkey: a health check pings it, nothing more. The execution server uses it only for Dev, where it makes a Valkey user for each project and gives each Dev API its own address. That is why the tool's container holds a Valkey: it serves the projects run in Dev, not the tool. `packages/queue` holds the helpers (`defineJob`, the connection) that applications use.

Valkey may be lost without losing data. The runs are in PostgreSQL, and the engine wakes up again.

## Shared packages

Code that the console and the servers both need lives in `packages/*`: `schemas` (the shapes of what the console and the API exchange), `db` (the tables), `environment-reader` (how an environment's admin API is read), `generator` (the starter of a project) and others. `AGENTS.md` and `docs/dev/architecture.md` list them.

## In the code

- `apps/api/src/projects` and `apps/api/src/accounts`: the projects, and the accounts with their sessions.
- `apps/api/src/projects/repository/executor-client.ts`: the calls to the execution server. `language-server.relay.ts`: the relay.
- `apps/executor/src/secret.ts`: the guard. `apps/executor/src/workspaces.controller.ts`: the closed list of routes.
- `apps/web/orval.config.ts` and `apps/web/src/api/fetch.ts`: the generated client.
- `packages/queue`, `packages/environment-reader`, `packages/schemas`: the shared packages named above.
- `docs/dev/architecture.md` and `AGENTS.md`: the map kept beside the code.
- ADR 0010 (`docs/decisions/0010-api-client.md`): the generated client. ADR 0020 (`docs/decisions/0020-environments-executor-and-conventions.md`): the execution server and its closed list. ADR 0054 (`docs/decisions/0054-desktop-application.md`): Local from the desktop application.
