# 0079. The tool is Neithly Studio

Date: 22 December 2026. Status: accepted, built.

## Context

The tool was called "No-code platform", and `nocode` in its technical names: a generic word that does
not tell it from the others. The owner named it **Neithly Studio**, and asked to rename everything,
invisible names included. Other Neithly projects will follow, so technical names say
`neithly-studio`, never `neithly` alone.

## Decision

```mermaid
flowchart TB
  subgraph Renamed["Renamed, the old name still read"]
    direction LR
    F["nocode.json, nocode.extensions.json"] --> F2["neithly-studio.json, …extensions.json<br/>(written at the next change)"]
    E["NOCODE_…, the nocode command"] --> E2["NEITHLY_STUDIO_…, neithly-studio"]
    K["keys nck_…, cookie and browser storage"] --> K2["nsk_…, taken over without signing out"]
  end
  subgraph Data["An existing instance, as it starts"]
    direction LR
    D["database nocode, role nocode_executor, Valkey user nocode"] -->|renamed| D2["neithly_studio…"]
    V["volume nocode-data, container nocode"] -->|"copied by the person, or kept"| V2["neithly-studio-data, neithly-studio"]
    S["secrets derived for Dev"] -->|change once| S2["new values"]
  end
```

The names kept on purpose:

- `Symbol.for("nocode.extension-users")` and `nocode:accepted-roles`: the guard of a project already
  generated and the SDK of its extensions meet on them.
- the addresses of the repositories and of the image, until the repositories are renamed.

## Rejected

- Renaming only what is shown: the technical names are cheapest to change now, before others depend
  on them.
- Refusing the old names: every project, extension and configuration made before would break.
- `neithly` as the technical name: the next Neithly projects need it free.

## Consequences

- The database is renamed in place, and an empty database that takes no connection keeps the old
  name: a previous version started again on the same volume (the updater does it when the new one is
  not healthy) fails instead of making itself an empty instance, whose first admin account anyone
  could have created. Going back takes the old volume (copied before), the backup of the update, or
  the names given back by hand (`docs/user/updates.md`).
- The commits of a project made before carry the old address of the tool: it is still recognised.
- The fallbacks of the old names are marked `OLD_` in the code, and can be removed once no instance
  and no project of before the rename remains.
