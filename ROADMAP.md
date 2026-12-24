# Roadmap

Where Neithly Studio stands and where it is going. This page is a direction, not a promise: there
are no dates, and the order can change with what users report. Ideas and votes are welcome on the
[Discord server](https://discord.gg/fVkY9T5tPs) or in an
[issue](https://github.com/neithly-com/neithly-studio/issues).

Each item says what changes for someone who uses the tool. The decisions behind them are in
[docs/decisions](docs/decisions), and the full design in [docs/nocode/design.md](docs/nocode/design.md).

| Section                                 | Means                                                   |
| --------------------------------------- | ------------------------------------------------------- |
| [In progress](#in-progress)             | Being built                                             |
| [Next](#next)                           | Decided and clear; it comes after what is in progress   |
| [Planned](#planned)                     | Decided, but later, or waiting for something else first |
| [Ideas](#ideas)                         | Not decided: to discuss before any work starts          |
| [Recently released](#recently-released) | What the last versions brought                          |

## In progress

- **Packages from npm** added to a project from the editor.
- **Simpler API routes**, with their documentation in Swagger, and controllers edited from the
  visual views.
- **More room for extensions**: their own screens, what they depend on, and permissions in the
  generated applications.

## Next

- **Front applications in React and Vite**, with a live preview of each branch.
- **Stricter lint rules** on the code of the tool.

## Planned

- **An AI assistant** inside the tool, then several conversations at once and guided tours of the
  interface.
- **Extensions that build on npm packages**.
- **A Webhook trigger** for workflows, and **passkeys** to confirm serious actions.
- **Linking a remote repository without an access token**, and linking a hosted application to the
  tool more simply.
- **An activity table in each project** (who did what).
- **Secondary environments** copied from a main one.
- **More in the editor**: utility steps (round, variable, max), and middlewares before or after routes
  and workflows.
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

- **Accounts and roles**, invitations, passkeys, sign-in with GitHub, and access project by project.
- **The editor**: a real code editor, reworked flowchart and stack views, richer steps, workflows that
  launch workflows, and tables with arrays, constraints and indexes.
- **Branches merged from the editor**, instead of merge requests
  ([ADR 0048](docs/decisions/0048-branch-merges.md)), and a page to fix a refused migration.
- **Extensions and their marketplace** ([ADR 0051](docs/decisions/0051-extensions-v2.md)): FastAPI,
  Django and Go applications beside NestJS, and modules such as sign-in.
- **Signed-in users and roles** in generated applications.
- **A new console**: project pages and groups, database screens, a guide inside the tool, a desktop
  application and an MCP server.
- **One Docker image**, for x86-64 and ARM, updated from the console.
