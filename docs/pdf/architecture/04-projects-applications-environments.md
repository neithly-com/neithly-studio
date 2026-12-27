# Projects, applications and environments

_In short: a project is one git repository. Each folder of `apps/` is an application, and each of four environments (Local, Dev, Staging, Production) holds those applications somewhere. The code is not kept in the tool's database: it is a git repository. The tool reads your APIs through their admin API, and moves changes from one environment to the next by merging branches._

## The three ideas

| Word        | What it is                                                               | Where it lives                                                              |
| ----------- | ------------------------------------------------------------------------ | --------------------------------------------------------------------------- |
| Project     | One git repository (a "monorepo": many programs in one repository)       | On the execution server of the tool, with an optional copy at your git host |
| Application | A folder `apps/<name>`: one deployable unit                              | In the repository                                                           |
| Environment | A place where applications are deployed: Local, Dev, Staging, Production | See below                                                                   |

A project always has four environments, made with it. You can rename them and change their branch or protection, but none is added or deleted.

![The anatomy of a project: one repository with APIs and a website, and the four environments that deploy them.](figures/04-project-anatomy.svg)

The tool keeps little itself, in its own PostgreSQL database: a row per project, application and environment, the drafts (unsaved edits, [chapter 1](01-overview.md)), and one row per _deployment_: an application placed in an environment, with its address and whether the tool may talk to it. No row means the environment does not hold that application.

## Kinds of application: what the tool does with each

An application has a **family**: an _API_ (an application that answers requests) or a _website_. Inside a family it has a **kind**, which names the framework. The tool lists all kinds in one _catalogue of kinds_.

|                                       | NestJS                                   | Vite                             | FastAPI                                             |
| ------------------------------------- | ---------------------------------------- | -------------------------------- | --------------------------------------------------- |
| Family                                | API                                      | Website                          | API (Python)                                        |
| Comes from                            | Built in                                 | Built in                         | [An extension](07-extensions.md)                    |
| Recognised by                         | `package.json` depends on `@nestjs/core` | `package.json` depends on `vite` | The manifest of the extension                       |
| Created from the console              | Yes                                      | No: commit its folder in `apps/` | Yes, if the extension offers a model                |
| Same commits, branches, merges        | Yes                                      | Yes                              | Yes                                                 |
| Run by the tool in Dev                | Yes                                      | Not yet                          | Yes                                                 |
| Workflows, tables, routes, runs, logs | Yes                                      | No                               | Through its admin API, which an API kind must serve |
| What Staging and Production list      | Address and admin key                    | Address only                     | Address and admin key                               |

Workflows, tables and runs belong to APIs: the engine lives in the API piece of a project ([chapter 5](05-the-generated-project.md)). A website calls those APIs over HTTP. An application in another language is a _guest_: the tool builds, runs and watches it, and it talks to the rest over HTTP and the shared database.

A folder of `apps/` that fits no kind is listed as unrecognised, with a reason (bad name, no `package.json`, neither kind). The tool also adopts applications that you commit by hand on `main` and on `dev`.

## What an environment shows

For an API, the tool reads its **admin API** (below): its workflows and routes, its runs, tables and logs, its health and the commit it runs. For a website, the tool only checks that its page answers, and shows the HTTP status. It holds no key for a website.

The project page ([figure 1](01-overview.md), chapter 1) shows one row per application and one column per environment. A cell stays empty ("No application") until you give the address where that application runs in that environment. The tool flags an environment whose running commit is behind its branch.

The branches in this table are those of your project's repository. The tool's own source code has branches with the same names, which are a different thing ([chapter 9](09-backup-and-updates.md)).

| Environment | Where it runs        | Branch by default           | Who deploys it                                                 |
| ----------- | -------------------- | --------------------------- | -------------------------------------------------------------- |
| Local       | Your machine         | `dev`                       | You, with `pnpm dev` in your clone, or the desktop application |
| Dev         | The execution server | `dev`                       | The tool, at each commit                                       |
| Staging     | A host you choose    | `staging`                   | You                                                            |
| Production  | A host you choose    | `main` (the default branch) | You                                                            |

**Local** is read by the [desktop application](09-backup-and-updates.md) only (a plain browser greys it out): neither its key nor its data goes through the tool's server. Each person has their own Local, with their own key.

**Dev** is one environment per project, shared by everyone who edits it. After each commit on `dev`, the execution server checks out the branch, installs, builds, creates the project's database, migrates and starts each API. Each project has its own database role and Valkey user. If a build fails, the previous code keeps running and the tool says so.

**Staging and Production** are yours: the tool does not host them. It reads them with the address (and key) you give.

## The admin API

Every generated API serves an **admin API**, a set of routes under `/admin/v1` that the tool uses to read the application and to send actions such as retrying a run. It is protected by an **admin key**, `ADMIN_API_KEY`: a random value of 32 characters or more, sent as a bearer token. Without that variable the admin API is closed. All APIs of one environment share the same key and the same database, so any of them can answer for the whole environment.

The tool stores each key sealed (encrypted, see [security](08-security.md)) and bound to the address it was given for, so changing an address makes the tool ask for the key again. An application can be marked _not connected_ (an internal API with no public address): the tool sends it nothing, and applications call each other over HTTP with a shared secret, `APPS_SECRET`.

Each application says which version of the admin API it speaks, and the console only asks for what that version knows. A project made with an older version therefore keeps working when the tool is updated.

## What happens when a project is created

Three parts of the tool take part: the API (which orchestrates and remembers), the execution server (which owns git) and the generator (which decides what the files say).

1. **The API records the project** (only an admin may create one) and its four environments in one transaction. The form asks only for a name, so a new project has no application. The identifier used in addresses comes from the name (`cafe`, then `cafe-2` if taken). By default, Local and Dev follow the branch `dev`, Staging follows `staging` and Production `main`; Staging and Production are _protected_.
2. **The execution server creates an empty repository**, owned by a system user of its own so that projects cannot read each other.
3. **The generator returns the starter files**: only the **core**, the root files any TypeScript repository needs ([chapter 5](05-the-generated-project.md)).
4. **The execution server commits them** on `main` with the message `chore: starter monorepo`, then creates `dev` and `staging` from it.
5. **A remote is linked, if you gave one.** Every branch is pushed to your empty repository; its address and token are kept sealed. Without a remote, the repository exists only on the tool's server, so add one.
6. **A background job** installs the dependencies and commits the lock file that records their exact versions.

If anything fails in steps 2 to 5, the half-made repository is deleted so that a retry starts clean. You can also start from an existing repository: the tool clones it and recognises its applications.

## What happens when an application is added

"New application" commits nothing. It prepares drafts that you read and commit.

1. The API checks that the name and folder are free on the branch.
2. The generator returns the files of `apps/<folder>`: the NestJS model, or the one an extension brings. If the project has no API yet, the first one also brings the **API piece**, the shared files an API needs.
3. The API saves all the files as drafts on the chosen branch, all or none, and records the application as _upcoming_ until its folder is committed.

Committing does the rest: the execution server writes the commit, runs the checks and deploys Dev. The database and the workflow engine come the same way, with the first table or workflow. Nothing is added "just in case".

## Merges and protected branches

The path of a change is told in [chapter 1](01-overview.md). What is specific to the tool is the merge. From the branch menu you ask it to merge `dev` into `staging`, then `staging` into `main`. Before it merges, the tool says what the merge does to the rows already there, which applications it removes, and any conflict to settle. For a protected branch you type the environment's name. With a remote, it fetches first and pushes the result.

A merge deploys nothing by itself: your host does, because it follows the branch. The tool has no merge requests of its own; for a review, open a pull request at your git host.

## Migrations

A **migration** is a file that changes the shape of a database (add a table, add a column). It is made from the table files in `packages/db`, and each API applies the pending ones as it starts. The tool refuses what it cannot do safely:

- **A rename it cannot tell from a delete.** It does not guess: it shows _Migration refused_, you answer, then it writes the migration.
- **Dropping the workflow engine's tables.** It never writes that migration.
- **Risky changes.** It warns of a required column with no default, a type change, or anything dropped or emptied; the merge window shows them, in red when data is lost.
- **Rows that refuse a migration.** Before Dev applies a migration to its rows, the page _Fix the migration_ tries it in a trial that is always undone, lists the columns Dev would refuse, and lets you give a value, make the column optional or undo the change. The fix is written on the branch, never into Dev's database.

While a migration is missing, Dev keeps the previous code, since the new code would look for columns that do not exist yet.

## In the code

- `apps/api/src/projects/`: the projects, applications, environments, the admin client and Dev.
- `packages/extensions/src/index.ts`: the catalogue of kinds. `packages/schemas/src/projects.ts`: the environments.
- `packages/generator/src/pieces.ts` and `starter.ts`: the core and the pieces.
- `apps/executor/src/`: the jobs, Dev and the migration trial.
