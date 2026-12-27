# Going further

_In short: this chapter is a map for the day you want to know more. It sends you to the right folder or document for a question, picks the decisions that explain the most, and lists the other guides and the public repositories of the project._

## Where to look next

All the paths below, and in the "In the code" lists of the other chapters, are relative to the repository https://github.com/neithly-com/neithly-studio.

| Question                                                                  | Where to look                                                                                                           |
| ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| How do I install and run the tool?                                        | `docs/user/installation.md`, then `docs/user/updates.md`                                                                |
| How do I use the console?                                                 | `docs/user/README.md`, which links every guide                                                                          |
| How do I do one precise thing, such as retrying a step or linking GitHub? | `docs/user/guides/`                                                                                                     |
| What are the exact names of files, variables, commands and routes?        | `docs/user/reference/`                                                                                                  |
| How do I run the tool from the source and send a change?                  | `CONTRIBUTING.md`, then `docs/dev/README.md`                                                                            |
| How are the parts connected, in short?                                    | `docs/dev/architecture.md` and `AGENTS.md`                                                                              |
| How does the console look and behave?                                     | `docs/dev/interface.md`, `docs/dev/screens.md` and `docs/dev/translations.md`                                           |
| How are tests written and run?                                            | `docs/dev/tests.md` and `docs/test-plan/`                                                                               |
| How are releases made?                                                    | `docs/dev/releases.md`                                                                                                  |
| How does a workflow really run?                                           | `packages/generator/base/packages/workflow/README.md`                                                                   |
| How does the visual editor read TypeScript?                               | `docs/nocode/design.md` and `docs/nocode/steps-as-methods.md`                                                           |
| How do I write an extension?                                              | `docs/user/guides/create-an-extension.md`, `docs/user/guides/write-an-extension.md` and `docs/dev/extension-screens.md` |
| Why was something decided?                                                | `docs/decisions/` (below)                                                                                               |

## The decisions that explain the most

Each important choice is written down in `docs/decisions/` as an **ADR** (architecture decision record): the context, the choice and what was rejected. There are over a hundred. These are the ones to read first, grouped by topic. An ADR can change a point of an older one, so when two disagree, the newer prevails. The `README.md` of that folder explains the format.

### The foundations

- **ADR 0000 - Monorepo template - stack decisions**: the technology of the repository, such as pnpm, Turborepo, NestJS and React.
- **ADR 0010 - Contract between the API and the front end**: the console uses a client generated from the API's OpenAPI document.
- **ADR 0005 - Migrations of the database**: how the shape of a database changes safely.
- **ADR 0081 - The tool is Neithly Studio**: the name of the tool and the names it kept.

### The shape of the tool

- **ADR 0019 - The editor: TypeScript as the only source, the git repository as the reference**: the code is the truth, the console only shows it.
- **ADR 0020 - Four environments, the executor and the conventions of the code**: Local, Dev, Staging and Production, and the execution server.
- **ADR 0021 - A single image to install the tool**: one image, one volume, and the supervisor.
- **ADR 0046 - The update button: an updater beside the tool**: only a separate container holds the Docker socket.
- **ADR 0054 - The desktop application**: an Electron window around the console, to read Local.

### Projects and applications

- **ADR 0017 - The applications of a project in the tool**: how applications, environments and admin keys relate.
- **ADR 0025 - A minimal project: applications and packages on demand**: a project starts with a core and grows by pieces.
- **ADR 0032 - Kinds of application: a platform open to any language**: families, kinds and guests.
- **ADR 0030 - Updating the code of the tool in a project**: how a project receives the new code that the tool writes, as a branch to review.
- **ADR 0034 - One Dev per project, each person's own Local, and merged saves**: who shares what.
- **ADR 0055 - Dev follows its branch, the other environments are updated by hand**: the tool deploys Dev only.
- **ADR 0048 - Merging branches from the editor**: merges replace merge requests.
- **ADR 0087 - Fixing the migration that Dev refuses, by trying it on its rows**: how a blocked migration is repaired.

### Workflows

- **ADR 0016 - Durable workflows**: the first design of the engine (its place is changed by ADR 0056).
- **ADR 0056 - One workflow engine: the platform drops its own**: only the engine inside each generated project remains.
- **ADR 0023 - Steps as methods: a workflow written in ordinary code**: why a step is a method.
- **ADR 0031 - A workflow that runs one run at a time**: runs queue by a value.
- **ADR 0060 - Idempotency keys on the routes of workflows**: a repeated request gives the first answer.
- **ADR 0082 - A run and a chain of events have a limit**: caps on steps and event chains.

### Security and accounts

- **ADR 0039 - Accounts, sessions and roles**: how people sign in and what they may do.
- **ADR 0053 - API keys for programs and AI assistants**: keys with the rights of an account.
- **ADR 0050 - An MCP server for AI assistants**: read by default, write only on purpose.
- **ADR 0088 - Before the first account, only the routes that make it answer**: nothing else opens until an admin exists.
- **ADR 0111 - A person goes past a warning, an API key asks one**: what an AI assistant may never do alone.
- **ADR 0086 - The documentation of a generated API is closed in production**: its pages answer the admin key alone.

### Extensions

- **ADR 0036 - Extensions: one format for whatever extends the tool**: the idea.
- **ADR 0051 - Extensions v2: one manifest, a JSON plan and a marketplace**: the manifest and the registry.
- **ADR 0076 - Hook points: where an extension plugs into an application**: named, versioned places.
- **ADR 0090 - Screens of official extensions, described as data**: a screen is data, drawn by the console, so no extension code runs there.
- **ADR 0091 - Extensions that need, adapt to and refuse each other**: requires, conflicts and adapts.
- **ADR 0100 - Table types: extensions work on the project's own tables**: an extension adapts to your columns.
- **ADR 0104 - Services an extension asks of the project**: an extension asks for a service and the project chooses who answers.
- **ADR 0096 - Writing an extension in short functions**: how an author writes a route, a node or a table in a few lines.
- **ADR 0097 - Events and workflows brought by an extension**: how an extension starts and runs workflows.
- **ADR 0105 - Trying an extension in a test project while it is written**: what `extension dev` does.
- **ADR 0107 - Checking an extension in three levels** (file `0107-checking-an-extension-in-three-levels.md`; another file also starts with 0107): what `check` verifies.
- **ADR 0108 - Publishing an extension in one command**: from the author's repository to the registry.

## The other guides of the repository

- `README.md`: what the tool is, and how to install it.
- `docs/user/`: the guide for people who use the tool, also shown inside the console in English and French.
- `docs/dev/`: the guide for people who change the tool.
- `docs/nocode/`: how a definition and the visual editor relate to the code.
- `docs/test-plan/`: each use case, tested under eight conditions.
- `CONTRIBUTING.md`: how to propose a change.
- `SECURITY.md`: how to report a vulnerability and what to know before hosting.
- `LICENSING.md`: the licences, summed up in the table below.
- `ROADMAP.md` and `CHANGELOG.md`: what is planned and what changed.

## Licences

| What                                         | Licence                                                                                                                                                                                    |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| The tool                                     | PolyForm Internal Use License 1.0.0, with two extra permissions (personal use, and forks published to propose changes): public source, but not open source. `LICENSING.md` gives the terms |
| The code the tool generates in your projects | BSD Zero Clause (`0BSD`): yours to use, sell or relicense                                                                                                                                  |
| The SDK of extensions (`@neithly-com/sdk`)   | MIT                                                                                                                                                                                        |

## The public repositories

All are under https://github.com/neithly-com.

| Repository                                               | What it holds                                                                             |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| https://github.com/neithly-com/neithly-studio            | The tool: this manual, the code, the guides and the decisions                             |
| https://github.com/neithly-com/neithly-studio-extensions | The official extensions                                                                   |
| https://github.com/neithly-com/neithly-studio-registry   | The list of available extensions, one small file each, and the signed index built from it |

## In the code

- `docs/decisions/README.md`: how the decisions are written and numbered.
- `docs/dev/README.md` and `docs/user/README.md`: the entry points of the two guides.
- `docs/pdf/architecture/`: the pages of this manual.
