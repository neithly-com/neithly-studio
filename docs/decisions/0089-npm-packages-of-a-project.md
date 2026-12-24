# 0089. Packages of a project: searched, previewed and changed in one commit

Date: 24 December 2026. Status: accepted, not built. The owner approved the plan and the mockups on
22 and 24 December 2026 (`docs/nocode`-style mockups: the package page opens in the editor's main
pane, as an extension does in VS Code).

## Context

A project is a pnpm monorepo. Adding a library today means editing `package.json` by hand: the
manifests, the lockfile and the choice about install scripts must agree, or the next install fails
(pnpm 12 stops with `ERR_PNPM_IGNORED_BUILDS` on an install script nobody ruled on). A package
can also be hostile: a name close to a popular one, a fresh version, a script that runs at install,
a source that is not the registry.

## Decision

- **One commit per change.** Adding, updating or removing a package writes the manifests, the
  lockfile and the decision on install scripts together, on the branch the user is on, and commits
  once. Drafts the user has not committed are left alone. A second change on the same branch waits
  for the first (the branch lock the executor already holds).
- **Preview before change.** The executor resolves the version, the size, the types, the
  dependencies it adds and the install scripts of the package and of its dependencies, without
  installing anything. The console shows it on the package page, with the readme.
- **Install scripts are blocked by default.** Every script found is written as blocked in the
  `permissions` block of `pnpm-workspace.yaml`, in the same commit. Only an admin allows one, per
  package. The generated projects install with `--ignore-scripts` in their image: the preview says so
  for a package that needs its script.
- **Sources.** Only registry packages, named by the rules of npm and a semver version or a known
  tag. Git URLs, `file:`, `link:`, `workspace:` and tarball URLs are refused by the API and the MCP.
  The `.npmrc` of the repository is never read to search or resolve.
- **The registry is one address for the installation**, set on the server (`NPM_REGISTRY`, the public
  registry by default), never by a project or a user. This keeps the search from reaching an address
  a user chose.
- **Roles.** A reader sees the packages. A developer adds, updates and removes. An admin also
  allows install scripts. The server checks it, the console only hides.
- **Known flaws and licences.** The preview shows the advisories of the chosen version and its
  licence. Like npm, a critical flaw does not block: the console asks a confirmation and offers the
  fixed version first. A strong-copyleft licence (GPL, AGPL) or none is flagged. A name close to a
  very popular package, a version under 7 days old, a package with few downloads or a deprecated
  one is flagged too. The minimum release age of pnpm (24 hours) stays, with no exception.
- **Removal.** Before it, the executor lists the files of the branch that still import the package;
  the console asks a confirmation if there are some. A package a generated file needs is `required`
  and cannot be removed. Removing an extension removes the packages only it used.
- **Log.** Until the activity journal of a project exists (#1453), the trace is the commit: one per
  change, with its author, its date and the package and version in its message. The journal will
  list them once it exists.
- **Limits.** Not built in this first version: a rate of changes per project and a maximum added
  size. The lock of the branch already runs the changes one after the other.
- **Advisories.** The page asks the bulk audit of the registry for the version shown. A critical
  flaw is a confirmation only, since npm does not block it. A registry that cannot answer says so
  (unknown, not none). The fixed version is not offered: the audit gives the vulnerable range only.
- **Same tools for an AI.** The MCP gets `search_packages`, `add_package`, `update_package` and
  `remove_package`, with the same checks. It cannot allow a script: it receives a refusal that says
  who can.
- **Later, not in this decision.** A pnpm store shared between projects, to save disk, once the
  isolation between the system users of the projects is designed.

## Diagram

```mermaid
flowchart TB
  A["The user searches a package and chooses where to install it"]
  B["The executor resolves version, size, scripts and flaws, installs nothing"]
  C["The user confirms; a script stays blocked unless an admin allows it"]
  D["One commit on the branch: manifests, lockfile, script decision"]
  E["The branch is installed, as the system user of the project"]
  F["TypeScript restarts: suggestions in the code and in the fields"]
  X["npm unreachable or version refused: nothing changes, the message says why"]
  Y["Install failed: the commit stays, retry or remove the package"]
  A --> B --> C --> D --> E --> F
  B -.-> X
  E -.-> Y
```

## Consequences

- New routes on the API, relayed to new routes of the executor (contract change, `operationId`s
  `searchPackages`, `previewPackage`, `addPackage`, `updatePackage`, `removePackage`).
- `pnpm-workspace.yaml` of an existing project is read, never assumed.
- A package that needs its install script works in Dev but not in the image; the preview warns.
- Disk: each project keeps its store for now.
