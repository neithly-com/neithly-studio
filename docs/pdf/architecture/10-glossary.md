# Glossary

_In short: this is a small dictionary of the words used in this manual: the ones that belong to Neithly Studio, and the tools around it that the manual names. Words that any developer knows are not listed. Each entry is one or two plain sentences, and points to the chapter that explains the idea in full. Entries are in alphabetical order._

## Terms

**Account**: a person's sign-in on the tool, made of an e-mail, a name and a password. Every account has one role (see [Security](08-security.md)).

**Admin API**: the set of routes under `/admin/v1` that every generated API offers to the tool, so that the tool can read its workflows, runs, tables and logs. It answers only to the admin key (see [Projects, applications and environments](04-projects-applications-environments.md)).

**Admin key**: the secret, named `ADMIN_API_KEY`, that opens the admin API of an application. The tool stores its copy sealed and never shows it again (see [Security](08-security.md)).

**ADR (architecture decision record)**: a short document in `docs/decisions` that says what was decided, why, and what was rejected. In this manual, "ADR 0021" is the file that starts with `0021` (see [Going further](11-going-further.md)).

**ALLOWED_HOSTS**: the setting that lists the domain names under which the tool's API answers. It protects against DNS rebinding, a trick where a hostile site makes your browser talk to a service on your own network (see [The single image](02-the-single-image.md)).

**API (application programming interface)**: a program that other programs call over the network, by sending requests to addresses such as `POST /orders`. In this manual, "the API" alone means the tool's own server, `apps/api`; an application of your project that answers requests is "an API" of the project's family.

**API key**: a secret that lets a program, such as the command line or an AI assistant, use the tool with the rights of an account. It is shown once, when it is made.

**API piece**: the part of a project that holds an API: its application folder and the packages it needs. It is added as drafts the first time something needs it (see [The generated project](05-the-generated-project.md)).

**Application**: one folder of `apps/` in a project that runs as its own program, such as a NestJS API or a Vite website (see [Projects, applications and environments](04-projects-applications-environments.md)).

**Attempt**: one try of a step. A step may be tried several times, and the wait between tries grows each time (see [Workflows and runs](06-workflows-and-runs.md)).

**Bare repository**: a git repository that holds the history but no checked-out files. The execution server keeps one per project (see [The console, the API and the execution server](03-console-api-and-execution-server.md)).

**Base (of the generator)**: the folder `packages/generator/base/`, a complete working monorepo with placeholders, from which every project is copied (see [The generated project](05-the-generated-project.md)).

**Branch**: a line of work in a git repository. A project has `main`, `dev` and `staging`; Dev, Staging and Production each follow one (see [Projects, applications and environments](04-projects-applications-environments.md)).

**BullMQ**: a Node.js library that keeps a queue of jobs in Valkey. The workflow engine uses it only to be woken up.

**Caddy**: a web server. In the image it serves the console, forwards `/api` to the API, and gets the HTTPS certificate when you give a domain (see [The single image](02-the-single-image.md)).

**Capability**: a named service that an extension can offer or need, such as `auth.user@1`. If several extensions offer it, a person picks one (see [Extensions](07-extensions.md)).

**Catalogue of kinds**: the single list, in `packages/extensions`, that tells the tool what each kind of application is and can do. Not to be mixed with the registry of extensions.

**Catch-up task**: the part of the workflow engine that looks in PostgreSQL every second for work that is due, such as finished sleeps and lost wake-ups (see [Workflows and runs](06-workflows-and-runs.md)).

**Check**: an automatic verification of a branch run by the execution server after a commit: types, lint, build and tests. An extension can add its own rules.

**Cold backup**: a copy of `/data` made while the tool is stopped, so that nothing changes during the copy (see [Backup and updates](09-backup-and-updates.md)).

**Console**: the web application, `apps/web`, that you open in your browser to use the tool.

**Cookie (session)**: the small piece of data a browser sends with each request to prove who you are. The tool's cookie is `HttpOnly`, which means scripts of the page cannot read it.

**Core**: the few files that any empty TypeScript project needs, and all that a new project starts with. Everything else comes as pieces (see [The generated project](05-the-generated-project.md)).

**Cron expression**: five fields that say at which minutes, hours and days something starts. A scheduled workflow uses one, with a time zone.

**Deployment**: an application placed in an environment: its address, and whether the tool may talk to it. It is one row of the tool's database (see [Projects, applications and environments](04-projects-applications-environments.md)). Also, in everyday speech, putting a version on a host.

**Desktop application**: the console in a window of its own, built with Electron. It needs a tool that already runs, and it is the only client that can read Local (see [Backup and updates](09-backup-and-updates.md)).

**Dev**: the environment that the tool itself runs, from the `dev` branch, redeployed at each commit. All the people who edit a project share it (see [Projects, applications and environments](04-projects-applications-environments.md)).

**Dispatcher**: the part of the workflow engine that delivers events: it creates the runs they start and unblocks the runs that wait for them (see [Workflows and runs](06-workflows-and-runs.md)).

**Docker socket**: the door through which a program controls Docker. Whoever holds it controls the whole host, so only the updater holds it (see [Backup and updates](09-backup-and-updates.md)).

**Draft**: a change made in the editor and not committed yet. Drafts are kept in the tool's database, one per branch and file, until you commit them.

**Engine (workflow engine)**: the code that runs workflows, records each step and resumes runs. It is not in the tool: each generated project holds its own copy in `packages/workflow` (see [Workflows and runs](06-workflows-and-runs.md)).

**Environment**: a place where a project runs: Local, Dev, Staging or Production. A project always has these four (see [Projects, applications and environments](04-projects-applications-environments.md)).

**Event**: a named message with a typed content, such as `order.paid`. A workflow can be started by one, wait for one or emit one.

**Execution server**: the second server of the tool, `apps/executor`. It is the only part that reads or runs the code of your projects, and only the API may call it.

**Extension**: a folder of code and an `extension.json` file that teaches the tool something new, such as a language or a sign-in method. Its type is either app-kind or module (see [Extensions](07-extensions.md)).

**Family**: the large group an application belongs to, an API or a website. Inside it, the kind names the framework.

**Generator**: the library `packages/generator` that turns a description into the text of every file of a project (see [The generated project](05-the-generated-project.md)).

**Git repository**: a folder with its whole history of changes, which developers use to keep code. In the tool, a project is one.

**Guard**: a check the supervisor makes before it starts anything: a lock on the volume, and a test that the data is not newer than the image (see [Backup and updates](09-backup-and-updates.md)).

**Guest**: an application in a language other than TypeScript. The tool builds, runs and watches it, but it talks to the rest over HTTP and the shared database.

**Hook point**: a named and numbered place of a project where an extension may plug in, such as `api.routes@1`. The number is the version of the contract (see [Extensions](07-extensions.md)).

**Idempotency key**: a value that stays the same at each attempt of the same work, so that an outside service can recognise a repeat and do it once. Steps receive one (see [Workflows and runs](06-workflows-and-runs.md)).

**Journal**: the record, in PostgreSQL, of each finished step of a run. The engine reads it to avoid doing finished work again.

**Just-in-Time package**: a shared package that is not built. Its `exports` point at its TypeScript source, and the app that imports it compiles it (see [The console, the API and the execution server](03-console-api-and-execution-server.md)).

**Kind (of application)**: the framework of an application, such as NestJS or Vite. Two kinds are built in; others come from app-kind extensions.

**Language server**: a program that reads a project and answers an editor's questions (errors, completions) over a standard protocol. The execution server runs it, and the API relays it to the editor.

**Lease**: the limited time during which a worker owns a run. If the worker dies, the lease ends and another worker takes the run.

**Lint**: an automatic check of the style of the code and of common mistakes, run with the checks of a branch.

**Local**: the environment on your own machine, started by `pnpm dev` or by the desktop application. Only the desktop application reads it, with a key of its own; a plain browser cannot (see [Projects, applications and environments](04-projects-applications-environments.md)).

**Lock file**: a file that records the exact versions installed. `pnpm-lock.yaml` does it for packages; an extension lock file records the extensions added to a project.

**Manifest**: the `extension.json` file of an extension, which says what it is, what it asks for and what it touches.

**MCP (Model Context Protocol)**: a standard way for an AI assistant to use a tool. The tool's MCP server is a command started on your machine that reads by default (see [Security](08-security.md)).

**Merge**: bringing the changes of one branch into another, for example `dev` into `staging`. The tool does it from the editor, through git, and has no merge requests of its own (see [Projects, applications and environments](04-projects-applications-environments.md)).

**Migration**: a file of SQL that changes the shape of a database. Each generated API applies the pending ones as it starts.

**Module (extension)**: an extension that brings ready-made code to add to the applications of a project.

**Monorepo**: one repository that holds several applications and packages. Both the tool and every project are monorepos.

**NestJS**: a Node.js framework that organises a server into modules, controllers (the routes) and services (the logic).

**Node (of the editor)**: a block of the visual editor that a workflow can call, such as "send an e-mail". An extension can bring some.

**OpenAPI**: a standard document that lists the routes of an API, their inputs and their answers. The API writes one, and orval reads it to make the console's client.

**Piece**: a part of a project, such as the API, the database, the engine or signed-in users, brought as drafts by the first thing that needs it (see [The generated project](05-the-generated-project.md)).

**pnpm**: the package manager that installs the dependencies of the monorepo, and runs the `neithly-studio` command of the tool's repository.

**PostgreSQL**: the database that holds the tool's data and the runs of each environment.

**Production**: the environment your users reach, on a host you choose. The tool reads it and does not deploy it.

**Project**: one git repository that you build in the tool, with its applications and its four environments (see [Projects, applications and environments](04-projects-applications-environments.md)).

**Protected (environment)**: an environment whose branch is read-only in the editor and where acting asks you to type its name. Staging and Production are protected by default.

**Provider**: a file of an extension that gives the project a way to sign people in, a source of roles, or a service lent to other extensions.

**Registry (extensions)**: the public repository `neithly-com/neithly-studio-registry`, which lists the available extensions without holding their code (see [Extensions](07-extensions.md)).

**Remote**: a copy of a repository on another server, such as GitHub. A project may have one; without it, the repository on the tool's volume is the only copy.

**Role**: what an account may do: admin, developer or reader (see [Security](08-security.md)).

**Run**: one execution of a workflow, with its own input, status and journal.

**Screen (of an extension)**: a page that an extension adds to the console, written as data and drawn by the console, so that no extension code runs there (see [Extensions](07-extensions.md)).

**Sealed**: encrypted together with what it is for, so that a stolen or edited database row cannot be moved to another place or another address (see [Security](08-security.md)).

**Secret column**: a column that an extension marks so that the tool never returns its value.

**Service (of an extension)**: something an extension asks of the project, such as sending an e-mail, without knowing who does it. The project picks who answers (see [Extensions](07-extensions.md)).

**Service (of the image)**: one of the five programs the supervisor starts: Caddy, the API, the execution server, PostgreSQL and Valkey (see [The single image](02-the-single-image.md)).

**Session**: the sign-in of a person on a browser, kept as a random token in a cookie. It lasts 30 days.

**Staging**: the environment between Dev and Production, on a host you choose, for the `staging` branch.

**Step**: a unit of work of a workflow whose result the engine records, written as a method marked `@Step`.

**Supervisor**: the small Node program that starts the five services of the image in order and restarts any that stops (see [The single image](02-the-single-image.md)).

**Table type**: a description, by an extension, of the columns it needs by its own names, so that it can work on a table you already have (see [Extensions](07-extensions.md)).

**Trigger**: what starts a workflow: an HTTP request, an event or a schedule.

**Type (of an extension)**: the `kind` field of its manifest: `app-kind` or `module`. Not to be mixed with the kind of an application.

**Updater**: the optional second container that replaces the tool by a newer image, because it alone holds the Docker socket (see [Backup and updates](09-backup-and-updates.md)).

**Valkey**: a fast in-memory store, a fork of Redis. It holds the wake-up messages of the engine and nothing that cannot be lost.

**Version (of a workflow)**: a number that goes up when a change would break the runs under way. The old code is kept beside the new for those runs.

**Vite**: a build tool for web front ends. The console is built with it, and it is one of the built-in kinds of application.

**Volume**: a folder that Docker keeps outside a container so that it survives its replacement. The tool keeps everything in `/data`.

**WebSocket**: a connection that stays open so that messages can go both ways. The editor uses one to reach the language server.

**Worker**: the part of the engine that takes a run for the length of a lease and executes its steps.

**Workflow**: a sequence of steps written as TypeScript that the engine can stop and resume. After a crash, a run carries on where it stopped (see [Workflows and runs](06-workflows-and-runs.md)).

## In the code

- `docs/user/README.md`: the guide for people who use the tool, with its own vocabulary.
- `docs/decisions/0038-vocabulary-of-the-console.md`: the words the console uses, and why.
- `docs/dev/translations.md`: the glossary of the console's texts, in English and French.
