# Extensions

_In short: an extension is a folder of code and one description file that teaches the tool something new, such as a language, a sign-in method or a way to send e-mails. It is installed once for the whole instance and added to a project only when a developer chooses to. Nothing of it runs inside the tool itself, and everything it writes in a project arrives as ordinary drafts that you read before you commit._

## Why extensions exist

The tool is built to understand two kinds of application: NestJS (a Node.js framework, used for APIs) and Vite (a build tool for web front ends). They are part of the tool, not extensions. Everything else is optional.

Packing every language and every feature into the tool would make it heavy for everybody. A server that runs no Python should not carry Python. So no extension comes installed: an instance imports the ones it wants, and a project adds the ones it needs.

An extension has one of two **types**, written in the `kind` field of its description file:

| Type                      | What it brings                                                                                                                                                                         | Example                                                                                         |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| **App-kind** (`app-kind`) | A new kind of application for `apps/` ([chapter 4](04-projects-applications-environments.md) explains kinds and families): a starting model, the tools of a language, an editor server | FastAPI, Django or Go                                                                           |
| **Module** (`module`)     | Ready-made code that is added to the applications of a project                                                                                                                         | Sign in with an email and a password, e-mails through your own SMTP server, files in S3 storage |

The official extensions are public, in the repository `neithly-com/neithly-studio-extensions`.

## What an extension can plug into

A module does not patch the code of your project in unpredictable places. It plugs into **hook points**: named, numbered places that the project declares, such as `api.routes@1` (the routes of an API). The number after `@` is the version of the contract. If an extension asks for a place the application does not have, the install is refused with a clear message. Nothing is silently ignored.

![What an extension can plug into: named places of the project, and two things that work differently.](figures/07-extension-plugs.svg)

Each contribution has its own file, found by the end of its name. This is what lets the tool read an extension without running it. The right-hand column is the hook point of the figure that the file plugs into.

| File                          | What it adds                                                                      | Hook point                                           |
| ----------------------------- | --------------------------------------------------------------------------------- | ---------------------------------------------------- |
| `*.route.ts`                  | A route: a method, a path, who may call it                                        | `api.routes@1`                                       |
| `*.provider.ts`               | A way to sign people in, a source of roles, or a service lent to other extensions | `api.auth@1`, `api.roles@1`, `api.services@1`        |
| `*.node.ts`                   | A block of the visual editor that a workflow can call                             | `workflow.nodes@1`                                   |
| `*.table.ts`                  | A table of the database                                                           | `db.tables@1`                                        |
| `*.event.ts`, `*.workflow.ts` | An event, and a workflow that starts on it or at a given time                     | `workflow.events@1`, `workflow.definitions@1`        |
| `*.hook.ts`                   | Code run before every request, or a whole NestJS module                           | `api.request@1`, `nestjs.imports@1` and a few others |
| `*.check.ts`                  | A rule checked with the project's own checks                                      | none: run with the checks of the project             |

The answers to a service (last row of the figure) are declared in the description file rather than in a file of their own.

Three more ideas deserve a longer word.

- **Screens.** A screen is a page that an extension adds to the console, for example a dashboard of its own. It is written as data, not as code, and the console draws it from a fixed set of components, so no extension code runs in the console.
- **Table types.** An extension can work on a table you already have, for instance your `customers`, instead of making its own. It asks for columns by its own names ("an e-mail", "a blocked flag"), and the person who adds it says which column of their table answers each one. A missing column can be created at that moment.
- **Services.** An extension can ask the project to send an e-mail, keep a file or call an AI model, without knowing who does it. The project chooses who answers (another extension, or its own code) and agrees to each extension separately.

The code of a module runs with the rights of the application it is added to. That is why the tool shows what a module asks for before anything is written, and warns more strongly when the author is not official.

## The description file: `extension.json`

Every extension has an `extension.json`. The `build` command of the author writes it from the code, so what a person reads before installing is always what the code does. Here are the main parts of the official SMTP module, shortened and for illustration only.

```json
{
  "manifest": 2,
  "kind": "module",
  "id": "neithly-com/smtp",
  "name": "SMTP",
  "version": "1.0.0",
  "description": "Send e-mails through your own SMTP server.",
  "targets": ["nestjs"],
  "settings": { "host": { "type": "string", "env": "SMTP_HOST" } },
  "permissions": { "env": ["SMTP_HOST", "SMTP_PASSWORD"] },
  "engines": { "neithly-studio": ">=2026.12.26" }
}
```

| Field         | Meaning                                                                                                                                                           |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`          | `<owner>/<name>`, the owner being the owner of the GitHub repository at the first publication. Once published, the id never changes, even if the repository moves |
| `version`     | A SemVer number (such as `1.2.0`), the same as the release tag of the repository                                                                                  |
| `targets`     | The kinds of application it can be added to                                                                                                                       |
| `settings`    | What the person is asked when adding it: yes/no, a choice, a text, a number or a secret. A secret is stored in an environment variable, never in the code         |
| `permissions` | What it will touch: variables, tables, routes, addresses. `check` compares this list with the real code, so it cannot understate                                  |
| `engines`     | The oldest version of the tool that can install it. Versions of the tool are dates, compared as dates                                                             |

## Needing, excluding and adapting

An extension can say how it relates to others.

| It says                                         | What the tool does                                                                                                                                                                   |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Requires** another extension, or a capability | Adds it too, in a version that suits both. A capability is a named service such as `auth.user@1`; if several extensions give it, the person picks one. The tool never picks for them |
| **Conflicts** with another                      | Refuses to add it while the other is there, and shows the reason the author gave                                                                                                     |
| **Adapts** to another                           | Requires nothing, works better when the other is there                                                                                                                               |

The whole set is written at once, all or nothing, with its dependencies first. Removing an extension that another one needs is refused, and the dialog offers to remove both.

## From the registry to a project

The path an extension takes has six steps.

![The path from an author's repository to the code of a project, in six steps.](figures/07-registry-to-project.svg)

1. **The author publishes** in a public GitHub repository and tags a release.
2. **The registry lists it.** The registry is a public repository, `neithly-com/neithly-studio-registry`. It holds no code, only one small file per extension that points to a folder of a repository. A check verifies that the person who lists it owns the repository, and runs the same `extension check` as the author. An hourly job reads the tags and writes `index.json`, which pins each version to its commit and records the SHA-256 hash (a fingerprint) of its archive.
3. **Your tool reads the index** in its **Discover** page, at most every quarter of an hour, and keeps the last good copy if the registry is down. Maintainers can mark versions as _verified_ by hand, and _revoked_ when they must no longer be offered. Extensions of `neithly-com` carry the _official_ badge.
4. **An admin installs it.** Only an admin installs, updates or removes extensions, because they apply to every project. The tool installs the newest version it accepts and runs none of the extension's code. An extension that is not in the registry can be imported from its GitHub address; the tool marks it **Not listed**.
5. **A developer adds it to a project.** A dialog goes through the choices (branch, applications, base address of the routes, settings, tables, services) and shows what would be written. Then the tool writes the files as **drafts** of the chosen branch. It commits nothing.
6. **You read, then commit.** The extension lives in `packages/` of your repository, and a lock file records exactly what was added.

### What is verified

Two independent checks protect the official list.

- **The list of official extensions is signed.** The tool checks an Ed25519 signature (a standard digital signature) against a public key that is part of its own code, in `packages/extensions/src/official-key.ts`. It reads the list about every hour. A copy whose signature fails, or that is older than one already seen, is thrown away. Without a network it keeps the last good copy. This is what makes "official" something the tool checks, not something an extension can claim.
- **Screens of official extensions are hashed in that list.** A screen file or a language file edited by hand no longer matches its hash, and the extension's screens are hidden.

An imported extension has neither of these guarantees. This is why the dialog warns about code that is not official: it runs with your data and your secrets.

## Updating and removing

Because the tool cannot tell a rename from a removal, it **never renames anything for you**. Before an update, it lists the tables, columns, variables, settings and routes that the new version no longer has, next to the author's changelog. You choose what to do (for a renamed table, the migration keeps the rows).

What you changed stays through an update: the path, access and rate limit you set on a route, and your own edits to the files. Where you and the extension changed the same lines, the tool leaves conflict markers for you to settle. An update is judged as a whole against the lock file, and refused if it would break what another extension needs.

Removing an extension takes its package away. Tables stay with their rows unless you choose **Delete** and type the table's name.

## Writing an extension

An extension is written with the SDK (software development kit) `@neithly-com/sdk`, published under the MIT licence, and the `neithly-studio` command. The command is run from a clone of the tool's repository, through pnpm; it is separate from the console.

```bash
pnpm neithly-studio extension init <folder> --id <owner>/<name>
pnpm neithly-studio extension build <folder>
pnpm neithly-studio extension check <folder>
```

| Command   | What it does                                                                                                                                                       |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `init`    | Starts from a model: `screens`, `nodes` or `sign-in`                                                                                                               |
| `build`   | Writes `extension.json` and its plans from your code                                                                                                               |
| `add`     | Fetches the types and comments of another extension that yours builds on, so your editor can complete what you write                                               |
| `preview` | Shows the screens of your extension on your machine as you edit them, with made-up data                                                                            |
| `dev`     | Installs the extension in a hidden test project on your machine, runs its API, and installs it again each time you save                                            |
| `check`   | Three levels: the files (formats, paths, permissions against the code), then a build in a witness project, then the extension's own tests                          |
| `publish` | Runs `check`, then does the git tag, the GitHub release and, the first time, a pull request to the registry, with your own `git` and `gh`. The tool holds no token |

## In the code

- `packages/extensions` the format, the store of installed extensions, the plans, the hook points (`src/hook-points.ts`), dependencies (`src/dependencies.ts`), the signature (`src/signature.ts`, `src/official-key.ts`).
- `packages/extension-sdk` the SDK an author writes with (`@neithly-com/sdk`).
- `packages/cli` the `extension` commands (`src/init.ts`, `src/dev.ts`, `src/check-extension.ts`, `src/publish.ts`).
- `apps/api/src/extensions` install, import and the marketplace (`marketplace.service.ts`).
- `docs/user/extensions.md`, `docs/user/reference/extensions.md`, `docs/user/guides/create-an-extension.md` and `docs/user/guides/write-an-extension.md`.
- `docs/dev/extension-screens.md` screens and signing the registry.
- ADR 0032 (kinds of application), ADR 0036 (extensions), ADR 0051 (manifest 2 and the marketplace), ADR 0076 (hook points), ADR 0090 (screens), ADR 0091 (dependencies), ADR 0096 (short writing), ADR 0097 (events and workflows), ADR 0100 (table types), ADR 0104 (services), ADR 0105 (`0105-trying-an-extension-in-a-test-project.md`) and ADR 0107 (`0107-checking-an-extension-in-three-levels.md`; another file also starts with 0107), ADR 0108 (publishing), all in `docs/decisions/`.
