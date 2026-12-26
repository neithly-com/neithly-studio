# 0099. The manifest of an extension is made from its code

Date: 26 December 2026. Status: accepted (one source approved on 25 December 2026). Completes 0051
and 0096.

## Context

`extension.json` said again what the code said: the version, the settings, each table, route and
variable. An author who forgot one was refused at the import, and a secret column left out of
`secretColumns` was refused by nothing: the tool showed it.

## Decision

- **`extension build` writes the whole `extension.json`.** `extension.ts` presents the extension; its
  plans give the permissions, its tables the secret columns, and what it uses the oldest version
  of the tool.
- **What only the manifest says stays**: its relations, its homepage, the hosts it calls. A manifest
  written by hand is still read, and the extensions already published pass `check` unchanged.
- **`check` names what differs**, and what to run. It compares only what the code says.
- The file stays in the repository of the author: the registry and the tool read it, and neither
  runs the code of an extension to know what it does.

```mermaid
flowchart LR
  subgraph before[Before]
    A1[extension.ts] --> P1[Plans]
    H1[Author, by hand] --> M1[extension.json]
  end
  subgraph after[After]
    A2[extension.ts and the files] --> B2[extension build]
    B2 --> P2[Plans]
    B2 --> M2[extension.json]
  end
```

## Rejected

- No `extension.json` at all: the tool would run the code of an extension to show its card.
- Hosts read from the calls of the code: an address made at run time would be missed, and the person
  would read a list that looks whole.

## Consequences

- Only `secret(…)` of the short writing fills `secretColumns`: `privateColumn(…)` of the older one hides
  a column by default without keeping it from anybody.
- A version of the tool asked for by the author is raised when the code needs a newer one, never
  lowered.
