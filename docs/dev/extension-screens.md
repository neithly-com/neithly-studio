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
