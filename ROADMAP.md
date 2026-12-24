# Roadmap

Where Neithly Studio stands and where it is going. This page is a direction, not a promise: there
are no dates, and the order can change with what users report. Ideas and votes are welcome on the
[Discord server](https://discord.gg/fVkY9T5tPs) or in an
[issue](https://github.com/neithly-com/neithly-studio/issues).

Each item says what changes for someone who uses the tool. The decisions behind them are in
[docs/decisions](docs/decisions), and the full design in [docs/nocode/design.md](docs/nocode/design.md).

| Section                                 | Means                                                   |
| --------------------------------------- | ------------------------------------------------------- |
| [In progress](#in-progress)             | Started, or written and waiting for its release         |
| [Next](#next)                           | Decided and clear; it comes after what is in progress   |
| [Planned](#planned)                     | Decided, but later, or waiting for something else first |
| [Ideas](#ideas)                         | Not decided: to discuss before any work starts          |
| [Recently released](#recently-released) | What the last versions brought                          |

## In progress

### Written, waiting for the next release

- **Projects and interface.** One layout for every list page, groups of projects and a list view,
  a real project page, settings for each application, and colors for each environment.
- **Branches instead of merge requests** ([ADR 0048](docs/decisions/0048-branch-merges.md)). Merge
  one branch into another from the editor; Dev follows its branch by itself, the other environments
  are updated by hand, and updates of the tool's code come as a branch to merge.
- **Editor.** A real code editor, reworked flowchart and stack views, an element explorer, richer
  steps and presets, API routes without a workflow, workflows that launch workflows, tables with arrays,
  constraints and indexes, and a reworked test mode.
- **Accounts and integrations.** User accounts and roles, data types shared between applications,
  the variables an environment lacks, GitHub and GitLab through their API, generated tests, a guide
  inside the tool, a desktop application and an MCP connector.
- **A minimal project** ([ADR 0025](docs/decisions/0025-minimal-project.md)). A new project starts
  with its core alone, and each piece comes with the first part that needs it.
- **Extensions and their marketplace** ([ADR 0051](docs/decisions/0051-extensions-v2.md)): anyone
  can publish an extension, see what it changes before adding it, update it and remove it. Their
  steps are called as typed functions, with a form of their own.
- **Applications in any language.** FastAPI, Django and Go, beside NestJS.

### Being built

- **Access by project.** Members see the projects they are given, and admins see all of them.
- **Signed-in users and roles in generated applications**: a route can ask for a signed-in user,
  with or without a role.
- **More for extensions**: they plug into named points of an application, and the fields of their
  steps get readable labels.
- **Database screens**: private columns, hidden by default, and changing routes and unique columns
  from the console.
- **Settings screens and their dialogs**, laid out again.
- **The guide as a documentation site**, with a sidebar, a search and a table of contents.
- **Safer changes of the database**: a refused migration is explained and fixed from a page of its
  own, and the MCP connector runs the checks before it commits or merges.
- **Safe to install for someone else**: a way to restore the backup of an update, and an image for
  `linux/arm64` too.
- **Finishing touches** on project cards, on references to earlier steps and on the Read a row step.

## Next

- **Front applications in React and Vite**, with a live preview of each branch.
- **Stricter lint rules** on the code of the tool.

## Planned

- **An AI assistant** inside the tool, then several conversations at once and guided tours of the
  interface.
- **Packages from npm** added to a project, and extensions that build on them.
- **A Webhook trigger** for workflows, and **passkeys** to sign in and to confirm serious actions.
- **Linking a remote repository without an access token**, and linking a hosted application to the
  tool more simply.
- **An activity table in each project** (who did what).
- **Secondary environments** copied from a main one.
- **More in the editor**: utility steps (round, variable, max), middlewares before or after routes
  and workflows, and editing controllers from the visual views.
- **Ratings and download counts** of the extensions.
- **Installation tests** on real machines and servers.
- **A performance comparison** of the workflow engine with similar tools.

## Ideas

These need a discussion before anything is built. Comments are welcome.

- **More application types**: Express, Next.js, discord.js, Flutter.
- **Internal applications** that are deployed but not exposed to the internet: how the tool reaches
  their admin API, and what the console shows for them.
- **A showcase website** with the latest documentation and examples, and a **public read-only demo**
  kept busy by scripts that simulate real activity.
- **Data**: import from another database or tool, search indexing, AI features (vectors, RAG).
- **Nodes and graphs that depend on the type of application**, and translations shipped by
  extension authors.
- A **mobile target**, and **error handlers and notifications** for workflows.

## Recently released

- Merge requests and promotions between environments, with conflicts and migrations.
- Actions on runs: cancel, pause, resume, retry from the failed step, relaunch.
- Statistics, performance and logs for each application.
- A visual editor on real TypeScript: flowchart, stack and code views of the same file.
- The tool in English and French, light and dark.
