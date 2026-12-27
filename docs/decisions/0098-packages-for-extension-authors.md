# 0098. Two packages for the authors of extensions

Date: 26 December 2026. Status: accepted (the MIT licence of the SDK on 25 December 2026, of the
models the day after), built, not published. Completes 0044, 0051 and 0096.

## Context

Writing an extension asked for a clone of the tool: the SDK and the command were packages of its
workspace. And the SDK was under the licence of the tool, which forbids what an author does with it:
give their extension away.

## Decision

- **Two packages**: `@neithly-com/sdk`, what an extension imports, and `neithly-studio`, the command.
  `extension init` starts a folder that needs nothing else.
- **The SDK is under MIT, and so are the files `extension init` writes** in the folder of an author, who
  could not give away what they start from otherwise. The command is the tool, and keeps its licence.
- **`dist` is the package.** The build of each writes there its manifest, licence and README. In the
  workspace, nothing changes: the SDK is read from its sources, and a project receives them.
- **The SDK is compiled file by file**, not bundled: its types keep their comments, and the modules
  that share a state or a type stay one.
- **A model is an extension of its own** in `packages/cli/templates`: compiled and tested as it is, its
  names replaced as it is copied.
- **A version of their own**, from 0.1.0, not the date of the tool: `v2026.12.19.2`, the second
  release of a day, is no version for npm.
- **The CI tries the packed files** as an author would, for each model. Publishing them is described in the addendum below.

## Rejected

- The name first approved, under the scope `@neithly`: it belongs to somebody else on npm, who could
  publish that name, and be installed in the place of ours.
- One package for both: an extension would install the command and its page (1.4 MB) to have types.
- `npm create neithly-extension`: a third package, to do what the command does.
- The SDK bundled in one file per entry: `./table` and `./testing` would each hold a copy of it.

## Consequences

- The command carries the licences of the libraries it bundles; its build fails on one that has none.
- Until the first publication, an author installs the two files the CI keeps, or packs them.

## Addendum: publishing

`.github/workflows/publish-npm.yml` publishes both from `main`, each when its version is new, with the
npm trusted publisher (the workflow file name is what npm recognises): no token exists. The first
version of each package is published by hand by the owner, as npm lets no workflow create one.

```mermaid
flowchart LR
  main["push to main that changes a version"] --> pack["job pack: builds, packs, tries as an author<br/>(installs dependencies, read rights only)"]
  pack -- tarballs as an artifact --> publish["job publish: installs nothing,<br/>id-token: write"]
  publish --> npm{"npm knows the package?"}
  npm -- "no (404)" --> warn["warning, nothing published<br/>(first version: the owner, by hand)"]
  npm -- "yes, version already there" --> skip["left alone"]
  npm -- "yes, new version" --> out["published"]
```

The one link of trust to keep in mind: the tarballs cross from `pack`, which runs dependencies, to
`publish`, as an artifact of the same run.
