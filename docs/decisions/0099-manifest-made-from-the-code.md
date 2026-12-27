# 0099. The manifest and the texts of an extension come from its code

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
- **A secret column is never lost.** Those marked `secret(…)` are added to those the manifest names,
  and one leaves only when its table no longer has it: a column hidden for nothing costs less than a
  secret shown. An author who stops marking a column takes it out of `extension.json` by hand.
- **`check` names what differs**, and what to run. It compares only what the code says.
- **The texts are in the code, in the language of the author** (`language`, English when not said).
  `locales/<language>.json` only translates them, by the text itself. A text falls back to English,
  then to the words of the author, who reads their own words in their own language. `check` refuses a
  translation that nothing says any more. The keys of a screen stay as they are.
- The settings are translated by `build`, into the manifest. The nodes and the events are translated when the tool
  reads the project: `locales/` is copied there, and the `package.json` it writes for the extension
  says the language when it is not English.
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

## The description in other languages

Settled on 27 December 2026 (#2410). The sentence on the card of an extension and on its page comes from
`description` in `extension.json`, which the registry copies into its index: it was in one language.

- **The author writes it in `locales/<language>.json`**, under `extension.description`. The one of
  `extension.ts` stays the default, shown in any language with no translation. The name is not translated.
- **`build` writes the translations in the manifest**, `"descriptions": { "fr": "…" }`, as it does for the
  settings, and `check` says when they differ. A kind of application, which has no `extension.ts`, has them written by
  hand in its `extension.json`.
- **The index of the registry copies `descriptions`** from the version it shows, beside `description`, which
  stays a string. The tool gives both to the console, for the marketplace, the extensions installed and the import.
- **Nothing to migrate, in either order**: a tool or a registry that does not know the field drops it, and an
  extension or an index without it shows its current sentence. The index stays at version 1. A list of translations
  that is badly written is left out, not the extension.
- The signed registry (ADR 0090) keeps its format: it holds the hashes of the `locales/` files, never a description.
- The key is nested, since the texts at the top of a language file translate those of the blocks by their text:
  a block with a field named `description` would take the sentence.

## Rejected

- A name for each text (`settings.registration`): one more thing to invent, and to look up when reading
  the code. The price is that rewording a text asks for its translation again. Two exceptions have a
  key: the labels of the table types (ADR 0100) and the description (above).
- `description` as an object by language: an older tool refuses the manifest, and drops the extension from
  its marketplace.
- The registry and the tool reading `locales/` for the description: more files to fetch for each release, in
  languages to guess, where one file says it all.
- The language in the lock: its version would change for all extensions, for the sake of a few.
- No `extension.json` at all: the tool would run the code of an extension to show its card.
- Hosts read from the calls of the code: an address made at run time would be missed, and the person
  would read a list that looks whole.

## Consequences

- Only `secret(…)` of the short writing fills `secretColumns`: `privateColumn(…)` of the older one hides
  a column by default without keeping it from anybody.
- A version of the tool asked for by the author is raised when the code needs a newer one, never
  lowered.
