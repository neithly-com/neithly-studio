# Projects, applications and environments

_In short: a project is one git repository. Inside it, each folder of `apps/` is an application, and each of four environments (Local, Dev, Staging, Production) runs those applications somewhere. The code is not kept in the tool's database: it is a git repository. The tool reads your applications through their admin API, and moves changes from one environment to the next by merging branches._

## The three ideas

| Word        | What it is                                                         | Where it lives                                                              |
| ----------- | ------------------------------------------------------------------ | --------------------------------------------------------------------------- |
| Project     | One git repository (a "monorepo": many programs in one repository) | On the execution server of the tool, with an optional copy at your git host |
| Application | A folder `apps/<name>` that runs as its own program                | In the repository                                                           |
| Environment | A place where applications run: Local, Dev, Staging or Production  | See below                                                                   |

A project holds at most 12 applications. It always has exactly four environments: they are made with the project and never added or deleted.

![The anatomy of a project: one repository, its applications, and the four environments that deploy them.](figures/04-project-anatomy.svg)

The tool keeps little itself, in its own PostgreSQL database: a row per project, application and environment, the unsaved edits called drafts, and one row per _deployment_: an application placed in an environment, with its address and whether the tool may talk to it. No row means the environment does not run that application.

## Application kinds

An application has a **family**: an API (a program that answers requests) or a website. Inside a family, it has a **kind**, which names the framework. TypeScript is the native language; two kinds are built in:

| Kind   | Family  | How the tool recognises its folder                                                                            |
| ------ | ------- | ------------------------------------------------------------------------------------------------------------- |
| NestJS | API     | `package.json` depends on `@nestjs/core`, and on either `@repo/workflow` (the workflow engine) or `@repo/env` |
| Vite   | Website | `package.json` depends on `vite`                                                                              |

The console creates only APIs. A Vite website is recognised when its folder is committed in `apps/`; the console cannot create one. Other kinds, such as a Python API, come from [an extension](07-extensions.md) and are recognised by the manifest it brings. Applications in other languages are _guests_: the tool builds, runs and watches them, but they talk to the rest over HTTP and the shared database. The tool lists all the kinds in one _catalogue of kinds_ (`packages/extensions`).

A folder of `apps/` that fits no kind is listed as unrecognised, with a reason: bad name, no `package.json`, not valid JSON, or neither kind. The tool also adopts applications that you add to the repository by hand, on the default branch (`main`) and on `dev`.

## What happens when a project is created

Creating a project is six steps, run by three parts of the tool: the API (which orchestrates and remembers), the execution server (which owns git) and the generator (which decides what the files say).

1. **The API records the project.** In one transaction it inserts the project, its icon and colour, and the four environments. The console form asks only for a name, so a new project starts with no application. The identifier used in addresses is made from the name (`cafe`, then `cafe-2` if taken). Local and Dev follow the branch `dev`, Staging follows `staging`, Production follows `main`. Staging and Production are _protected_: their branch cannot be edited directly, only merged into.
2. **The API asks the execution server for a repository.** The execution server (the `executor`, the program that runs everything that touches your code) creates an empty git repository for the project, owned by a system user of its own so that projects cannot read each other.
3. **The generator makes the starter files.** The API calls the generator (`packages/generator`), which returns the text of each file. With no application yet, the project gets only the **core**: the root files that any TypeScript repository needs, such as `package.json` and `tsconfig.json` ([chapter 5](05-the-generated-project.md) lists them).
4. **The execution server commits them** on `main`, the default branch, with the message `chore: starter monorepo`, signed by the tool. It then creates the branches `dev` and `staging` from it.
5. **A remote is linked, if you gave one.** The execution server pushes every branch to your empty repository. The API keeps the address and the token _sealed_, that is encrypted with a secret of the tool: the token is never shown again. Without a remote, the repository exists only on the tool's server, so add one.
6. **A follow-up job runs in the background.** It installs the dependencies and commits the lock file that records their exact versions, which the Dockerfile and the CI need.

If anything fails in steps 2 to 5, the half-made repository is deleted, so a retry starts clean. You can also start from an existing repository: the tool clones it and recognises its applications.

## What happens when an application is added

"New application" does not commit anything. It prepares everything as drafts that you read and commit.

1. The API checks the limit of 12, and that the name and folder are free on the branch.
2. The API asks the generator for the files of `apps/<folder>`: the NestJS model, or the model an extension brings for a guest kind. If the project has no API yet, the first one also brings the **API piece**: the shared files an API needs and the project lacks. A _piece_ is an optional part of a project, added only when something asks for it; [chapter 5](05-the-generated-project.md) lists them.
3. The API saves all the files as **drafts** on the chosen branch, all or none. A draft is a file changed and not yet committed; it is kept in the tool's database, one per branch and path.
4. The API records the application in its database, flagged _upcoming_: known, but its folder is not committed yet. It stops being upcoming once the folder is on `main` or `dev`, which the tool re-reads.

Committing then does the rest: the execution server writes the commit, runs the checks, and deploys Dev. The other pieces of a project, the database and the workflow engine, come the same way. The first table or workflow brings them as drafts, with the shared files they touch. Nothing is added "just in case".

## How an environment runs an application

Each environment deploys each application at an address. For an API, the tool talks to it through its **admin API**, a set of routes under `/admin/v1` that every generated API has. Through it the tool reads the description of the application (its workflows and routes), the runs, the tables and rows, the logs and the health, and sends actions such as retrying a run.

The admin API is protected by one **admin key**, `ADMIN_API_KEY`: a random value of 32 characters or more, sent as `Authorization: Bearer <key>`. Without that variable set, the admin API is closed and answers as if the routes did not exist. All the APIs of one environment share the same key, and any of them can answer for the whole project, because the APIs of an environment share one database.

The tool stores the key sealed, like a remote's token: a copy of the tool's database yields no key. The key is bound to the addresses it was given for, so changing an address makes the tool ask for it again. An application can be marked _not connected_ (an internal API with no public address): the tool then sends it nothing, and the applications call each other over HTTP with a shared secret, `APPS_SECRET`.

| Environment | Where it runs        | Branch    | Who deploys it                                                                        |
| ----------- | -------------------- | --------- | ------------------------------------------------------------------------------------- |
| Local       | Your machine         | `dev`     | You, in your clone of the project with `pnpm dev`, or through the desktop application |
| Dev         | The execution server | `dev`     | The tool, at each commit                                                              |
| Staging     | A host you choose    | `staging` | You                                                                                   |
| Production  | A host you choose    | `main`    | You                                                                                   |

**Local** is read by the desktop application only (in a plain browser it is greyed out): neither its key nor its data goes through the tool's server. The application can start it for you. Each person has their own Local, with their own key.

**Dev** is one environment per project, shared by everyone who edits it. After each commit on `dev`, the execution server runs a job in order: check out the branch, install, build, create the database, migrate, start. Each project gets its own PostgreSQL role and database and its own Valkey user, and each API gets a port, an admin key and the commit it runs. If a build fails, the previous code keeps running and the tool says so.

**Staging and Production** are yours. The tool does not host them: it reads them with the address and key you give. It only notices when the head of the branch is not the commit that runs.

## From a draft to Production

A change travels through five stages. The tool does all but one: your host does the fourth.

![The path of a change: draft, commit on dev, Dev deployed, merge to staging, merge to main.](figures/04-change-path.svg)

1. **Draft.** You edit in the console. Each save is a draft. If two people edit the same file, the tool merges their saves like git does: only lines both changed become conflicts.
2. **Commit.** You tick the files and write a message. The execution server commits on `dev` and runs the checks, which warn about missing files, TypeScript errors, possible secrets and data that would be lost. If tables changed, a job writes the migration (below) and Dev is deployed again.
3. **Merge.** From the branch menu you ask the tool to merge `dev` into `staging`, then `staging` into `main`. Before it merges, the tool says what the merge does to the rows already there, which applications it removes, and any conflict to settle. For a protected branch you type the environment's name. With a remote, the tool fetches first and pushes the result.
4. **Deploy.** A merge deploys nothing by itself: your host does, because it follows the branch. The tool has no merge requests of its own; for a review, open a pull request at your git host.
5. **Watch.** The tool reads the environment and flags it when its running commit is behind its branch.

## Migrations

A **migration** is a file that changes the shape of a database (add a table, add a column). In a generated project, it is made from the table files in `packages/db`, and each API applies the pending ones as it starts.

The tool refuses what it cannot do safely:

- **A rename it cannot tell from a delete.** When the migration tool cannot tell whether a column was renamed or deleted and recreated, the tool does not guess: it shows _Migration refused_, you answer, then it writes the migration.
- **Dropping the workflow engine's tables.** The tool never writes that migration, and Dev keeps the version that runs.
- **Risky changes.** It reads each migration and warns of a required column with no default, a type change, or anything dropped or emptied. The merge window shows these as warnings, in red when data is lost.
- **Rows that refuse a migration.** Before Dev applies a migration to its real rows, the page _Fix the migration_ tries it in a trial that is always undone, lists every column Dev would refuse, and lets you give a value, make the column optional, or undo the change. The fix is written on the branch, never into Dev's database.

While a migration is missing, Dev keeps the previous code, since the new code would look for columns that do not exist yet.

## In the code

- `apps/api/src/projects/projects.service.ts`: creates the project, its environments, and the rows.
- `apps/api/src/projects/repository/repository.service.ts`: makes the repository and the starter commit.
- `apps/api/src/projects/applications.service.ts` and `repository/application-folders.ts`: new applications and the reading of `apps/*`.
- `apps/api/src/projects/environments/` and `dev/`: the admin client, keys, addresses, and Dev.
- `packages/schemas/src/projects.ts`: the four fixed environments.
- `packages/db/src/tables/`: `projects`, `applications`, `environments`, `deployments`, `drafts`.
- `packages/extensions/src/index.ts`: the catalogue of application kinds.
- `packages/generator/src/pieces.ts` and `starter.ts`: the core and the pieces.
- `apps/executor/src/jobs.ts`, `dev/`, `migrations/`: the jobs, Dev, and the migration trial.
- ADR 0005, 0017, 0020, 0022, 0024, 0025, 0032, 0033, 0034, 0048, 0055 and 0087 in `docs/decisions/`.
