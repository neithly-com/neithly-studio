# 0109. An extension imports the functions another shares

Date: 26 December 2026. Status: accepted (diagram approved by the owner on 26 December 2026).
Completes 0091, 0096 and 0099.

## Context

An extension used another through a service: `context.use("neithly-com--profiles")`, an object without
types, under a key its author looked up, once `requires` or `integrates` was written by hand in
`extension.json`. Nothing said that a function used was gone before the application ran.

## Decision

- **`public.ts`, at the root, is what an extension shares.** The rest cannot be reached.
- **`import { sendMail } from "#extensions/neithly-com/mail"`** names it by its id (#1972). The `#` is that
  of the private imports of Node: such a name is never a package of npm, which `@neithly-com/mail`
  could become in other hands. `check` refuses that form for an extension, and gives the right one.
- **`optional("#extensions/neithly-com/mail")`** is for one the code does without: `undefined` where it
  is not installed.
- **`build` makes `requires` and `integrates` from these**, with `^` and the version the author writes
  against. What the author wrote there by hand stays: a capability or a screen has no import.
- **The install links them.** The import becomes that of the package the other has in the project
  (`@repo/neithly-com--mail/public`), which the `package.json` of the extension then names. The
  optional ones are read from `extension-links.ts`, which the tool writes in the package of the
  extension: adding or removing the other writes that file again, never the code of the author.
- **Refused, by name**: a function that `public.ts` does not share, an update that takes away one in
  use, and two extensions that import each other, `optional` included, since no build could order
  their packages. `build` also refuses an extension read with `optional` in one file and imported in
  another, even for a type, since the code would not compile without it; and `export *` from another
  extension in `public.ts`, whose names could not be read there.
- **`extension add <owner/name>`** brings the shared files and their types in `.neithly`, out of git;
  `extension.json` keeps the version. `check` compares them with the last release in the range.

```mermaid
flowchart LR
  subgraph author[Folder of the author]
    I["import from #extensions/neithly-com/mail"] --> B[extension build]
    O["optional(#extensions/ada/chat)"] --> B
    A[extension add] -. types, version .-> I
    B --> M["extension.json: requires, integrates"]
  end
  subgraph project[Project]
    M --> S[Install: Mail first, then this one]
    S --> P["@repo/neithly-com--mail/public"]
    S --> L["extension-links.ts: chat is there, or not"]
  end
```

## Rejected

- Imports rewritten to a relative path in the other package: its `package.json` would not say the
  dependency, and Turborepo would build them in any order.
- `optional` as a lookup at run time: the bundler would leave the other out, or carry it always.
- An older tool given the new writing: `engines` asks for the first version that links the imports.
- The types of the other in git: they would be a second copy, that nobody updates.

## Consequences

- The code kept for the runs under way (ADR 0097) reads the links of today, as it reads the tables of
  today. A workflow that asks around its steps whether an optional extension is there may so take
  another path when that one comes or goes during a run.
- The lock does not change: the links are read from the code each time an extension comes or goes.
- The types come from the compiler of the author, without the npm packages of the other: a type of
  one of them is `any`.
- A type is compared by its text: rewriting one in another form is reported as a change.
- A shared function has neither the settings nor the database of its extension. The services stay for
  those that need them.
- Extensions already published, their services and their relations are unchanged.
