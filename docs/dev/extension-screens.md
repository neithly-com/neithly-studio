# Writing the screens of an extension

For authors of official extensions (ADR 0090). A screen is plain JSON in `screens/*.screen.json`; the
tool draws it, nothing of yours runs in the console.

## Texts

Write a key, and put the words in one file per language:

```json
// screens/permissions.screen.json
{
  "ui": 1,
  "id": "permissions",
  "title": { "key": "title" },
  "at": "ui.project-page@1",
  "body": [{ "type": "heading", "text": { "key": "rights.heading" } }]
}
```

```json
// locales/en.json (required)          // locales/fr.json (optional)
{ "title": "Permissions",              { "title": "Permissions",
  "rights": { "heading": "Rights" } }    "rights": { "heading": "Droits" } }
```

- `rights.heading` is the same key whether the file nests it or writes `"rights.heading"`.
- The console shows the language of the person, else English. A key with no text shows nothing.
- A text written directly (`"title": "Permissions"`) is one language, English by preference. The
  older `{ "en": "…", "fr": "…" }` still works.
- `neithly-studio extension check` fails on a key missing from `locales/en.json` and names the file
  and the key; a key missing from another language is a warning.
- The language files are signed with the screens: change one, and the extension must be signed again.

## In the editor

Start a screen with `"$schema": "../node_modules/…/screen.schema.json"` (the file
`packages/extensions/screen.schema.json`, kept equal to the format by a test): an editor then
completes and checks the file as you write it. `check` says each problem with its line and path,
for example `screens/p.screen.json: line 8: body.1.label: Invalid input`.

## A grid of rights (`table`, `choice`)

```json
{
  "type": "table",
  "rows": { "tool": "tables" },
  "rowTitle": { "key": "table" },
  "columns": [
    {
      "type": "column",
      "each": { "document": "permissions.json", "path": "roles", "key": "id", "title": "name" },
      "cells": [
        {
          "type": "field",
          "document": "permissions.json",
          "path": "{item}.rights.{row}",
          "key": "read",
          "label": { "key": "read" },
          "control": "choice",
          "icon": "eye",
          "inList": { "value": "read", "denied": "{item}.denied.{row}" },
          "extend": { "at": "permissions#matrix.cell@1" },
          "options": [
            { "value": "none", "label": { "key": "none" }, "state": "none" },
            { "value": "denied", "label": { "key": "denied" }, "state": "denied" },
            { "value": "allow", "label": { "key": "allow" }, "tone": "success" }
          ]
        }
      ]
    },
    { "type": "slot", "at": "permissions#matrix.column@1" }
  ]
}
```

- **Rows** come from the tables of the project (`{ "tool": "tables" }`) or from an array of a
  document. **Columns** are written in the screen, made one per element of an array (`each`), or
  brought by other extensions to a `slot`: their screen has `column` components, and their cells
  read and write the data of their own extension.
- In a cell path: `{row}` and `{column}` are the keys of the cell, `{item}` is the place of the
  column's element in its array (`roles.2`), so the data may stay inside each role or profile, and
  `{field}` is the `key` of the field.
- `inList` makes a choice add or remove a value in an array (`allow`, `none`, and `denied` with a
  second array). `options` may carry `tone`, `hint`, `mark` (`dot`, `triangle`, `square`) and a `state`
  (`none` dotted, `denied` struck).
- `extend` opens a slot in the menu of the icon: a screen there holds `choice-group` components, a
  second choice written in the document of the extension that brought it (the scope). The mark of the
  option it has chosen shows on the icon.
- `each.extension` or `rows.extension` reads, read only, a document of another extension, and only
  one that declares `"shared": true` in its `*.document.json`; otherwise the grid says so and shows
  no columns. Every extension writes only in its own `data/`.
- In a `list`, `add.default` may hold `{ "$generate": "id" }`: an identifier made once when the row is
  added, kept for good.
