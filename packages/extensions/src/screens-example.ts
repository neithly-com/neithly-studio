/**
 * The screen of the Permissions extension and the column Scope adds to it, as the files of their
 * packages would hold them (ADR 0090). Illustrative: the names of the real extensions are those of
 * their own design; the format is the real one, and `screens-example.test.ts` reads both with it.
 */

export const PERMISSIONS_SCREEN = `{
  "ui": 1,
  "id": "permissions",
  "title": { "key": "title" },
  "at": "ui.project-page@1",
  "body": [
    { "type": "heading", "text": { "key": "rights.heading" } },
    {
      "type": "field",
      "document": "rules.json",
      "path": "whenNoRule",
      "label": { "key": "rights.whenNoRule" },
      "control": "select",
      "options": [
        { "value": "deny", "label": { "key": "rights.deny" } },
        { "value": "allow", "label": { "key": "rights.allow" } }
      ]
    },
    { "type": "slot", "at": "permissions#matrix.column@1", "mode": "multiple" }
  ]
}
`;

/** `locales/en.json` of Permissions: the same keys in `locales/fr.json`, one file per language. */
export const PERMISSIONS_EN = `{
  "title": "Permissions",
  "rights": {
    "heading": "Rights on tables",
    "whenNoRule": "Without a rule",
    "deny": "Refuse",
    "allow": "Allow"
  }
}
`;

export const SCOPE_COLUMN = `{
  "ui": 1,
  "id": "scope-column",
  "title": { "key": "title" },
  "at": "permissions#matrix.column@1",
  "rank": 20,
  "body": [
    {
      "type": "field",
      "document": "scope.json",
      "path": "default",
      "label": { "key": "default" },
      "control": "select",
      "options": [
        { "value": "all", "label": { "key": "all" } },
        { "value": "team", "label": { "key": "team" } },
        { "value": "own", "label": { "key": "own" } }
      ]
    }
  ]
}
`;

/** `locales/en.json` of Scope: each extension has its own files, its keys never meet another's. */
export const SCOPE_EN = `{
  "title": "Scope",
  "default": "Default scope",
  "all": "All rows",
  "team": "Own team",
  "own": "Own rows"
}
`;

/** The slot Permissions opens in its own screen, for the others to fill (not read by the tool yet). */
export const PERMISSIONS_SLOTS = `{
  "slots": [{ "id": "permissions#matrix.column@1", "mode": "multiple" }]
}
`;
