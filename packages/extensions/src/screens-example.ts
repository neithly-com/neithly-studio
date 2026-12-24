/**
 * The screen of the Permissions extension and the column Scope adds to it, as the files of their
 * packages would hold them (ADR 0090). Illustrative: the names of the real extensions are those of
 * their own design; the format is the real one, and `screens-example.test.ts` reads both with it.
 */

export const PERMISSIONS_SCREEN = `{
  "ui": 1,
  "id": "permissions",
  "title": { "en": "Permissions", "fr": "Permissions" },
  "at": "ui.project-page@1",
  "body": [
    {
      "type": "heading",
      "text": { "en": "Rights on tables", "fr": "Droits sur les tables" }
    },
    {
      "type": "field",
      "document": "rules.json",
      "path": "whenNoRule",
      "label": { "en": "Without a rule", "fr": "Sans règle" },
      "control": "select",
      "options": [
        { "value": "deny", "label": { "en": "Refuse", "fr": "Refuser" } },
        { "value": "allow", "label": { "en": "Allow", "fr": "Autoriser" } }
      ]
    },
    { "type": "slot", "at": "permissions#matrix.column@1", "mode": "multiple" }
  ]
}
`;

export const SCOPE_COLUMN = `{
  "ui": 1,
  "id": "scope-column",
  "title": { "en": "Scope", "fr": "Portée" },
  "at": "permissions#matrix.column@1",
  "rank": 20,
  "body": [
    {
      "type": "field",
      "document": "scope.json",
      "path": "default",
      "label": { "en": "Default scope", "fr": "Portée par défaut" },
      "control": "select",
      "options": [
        { "value": "all", "label": { "en": "All rows", "fr": "Toutes" } },
        { "value": "team", "label": { "en": "Own team", "fr": "Son équipe" } },
        { "value": "own", "label": { "en": "Own rows", "fr": "Les siennes" } }
      ]
    }
  ]
}
`;

/** The slot Permissions opens in its own screen, for the others to fill (not read by the tool yet). */
export const PERMISSIONS_SLOTS = `{
  "slots": [{ "id": "permissions#matrix.column@1", "mode": "multiple" }]
}
`;
