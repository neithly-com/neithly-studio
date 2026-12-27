# The console, the API and the execution server

_In short: three applications do the work. The console is what you see in the browser; the API is the one door the console uses and the only part that writes to the tool's database; the execution server is the only part that touches your code. The browser calls the API, the API calls the execution server, and never the other way round._

## Three apps, three jobs

Three apps of the tool's own repository matter for how it works.

### The console

`apps/web` is a **single-page application**: a web application that loads once and then changes its screens without reloading the page. It is written with React and built with Vite, in English and French. Caddy serves its files ([chapter 2](02-the-single-image.md)). The console holds no secret of the tool and no data of its own, apart from your preferences; everything else is asked of the API. In the desktop application it also holds the key of Local.

The console never writes the address of a route by hand: it uses a client generated from the API's OpenAPI description (a standard format that lists the routes and their answers), so a change of the API that the console does not follow stops its build.

### The API

`apps/api` is a NestJS server. It:

- knows the **accounts and their sessions**: the browser keeps a session cookie, `neithly_studio_session`, which scripts on the page cannot read;
- knows the **projects, applications and environments**, with the address and the sealed admin key of each ([chapter 4](04-projects-applications-environments.md));
- keeps the **drafts** of the editor and who signed each commit;
- asks the execution server for everything about the code of a project, and reads the environments through their admin API;
- checks the account's rights on every call.

It is **the only app that writes to the tool's PostgreSQL**.

### The execution server

`apps/executor` is a second NestJS server, called the execution server because it is the only part that runs, or reads, the code of your projects. It holds:

- **one bare git repository per project** (the history, without checked-out files), in `/data/workspaces`;
- the **jobs** of a branch: checks, tests, migrations, the lockfile. A job starts in the background and the console follows it;
- **Dev**: it builds the `dev` branch and runs the project's APIs, each project with its own database and Valkey user. Dev runs the applications that serve the admin API; it does not run websites;
- the **language servers** of the editor;
- the **tools** that an extension's kind of application needs, installed once for everybody.

Each project has a system user of its own: its commands run as that user, in a folder closed to the others, with no password of the tool. So the code of your projects never runs inside the API. The API only asks; the execution server acts.

## Who may call whom

The map in [chapter 1](01-overview.md) shows the calls; this table gives the credential each carries.

| From                | To                       | Credential                                                                                                                                |
| ------------------- | ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Browser             | API                      | The session cookie, over `/api`. People and tools that are not a browser (the command line, the MCP server) use an API key of an account. |
| API                 | Execution server         | `EXECUTOR_SECRET`, as a bearer token.                                                                                                     |
| API                 | PostgreSQL               | Its own role. It pings Valkey, with its own user, for the health check only.                                                              |
| Execution server    | PostgreSQL and Valkey    | A role and a user of its own, which may only make the databases and users of Dev.                                                         |
| API                 | Dev, Staging, Production | The admin key of that environment, for an API. A website has none: the API only asks for its page.                                        |
| Desktop application | Local                    | The key of Local, kept by the application, straight to your machine (chapter 9).                                                          |

The browser never talks to the execution server, to PostgreSQL or to Valkey: the API is the only door, which is why it holds the rights checks.

The execution server listens on `127.0.0.1:3200` only. Every route but its health check requires the secret, compared in constant time; without a secret configured, it refuses everything. Its routes are a **closed list**: each does one named thing (read a file, commit, merge, start a job, run a migration check, and so on), and none runs a command someone sends. If the API were compromised, it could still only ask for what the list offers.

## The editor's language server

When you open a TypeScript file, errors and completions come from the project's own TypeScript, started as a language server on its installed packages inside the execution server. The editor reaches it through a **WebSocket** (a connection that stays open for messages both ways) that the API relays: it checks the session, the right to read the project, and that the request comes from the console itself, then opens a second WebSocket to the execution server with the secret.

## In the code

- `apps/api/src/projects` and `apps/api/src/accounts`: the projects, and the accounts with their sessions. `projects/repository/executor-client.ts` makes the calls to the execution server; `language-server.relay.ts` is the relay.
- `apps/executor/src/secret.ts` (the guard) and `workspaces.controller.ts` (the closed list of routes).
- `apps/web/orval.config.ts`: the generated client.
- `packages/environment-reader`: how an environment's admin API is read, shared by the API and the desktop application.
