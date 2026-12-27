# Écrire une extension, de la première commande à la publication

Ce guide suit une extension, `ada/word-tools`, d'un dossier vide à sa publication. Chaque exemple de code est un vrai fichier : la CI le vérifie avec le SDK, et un test échoue si cette page et le fichier diffèrent.

## 1. Commencer

```bash
pnpm neithly-studio extension init word-tools --id ada/word-tools --model nodes
cd word-tools && npm install
```

`init` écrit `extension.ts`, une icône provisoire et des exemples. Tout ce qu'une extension apporte se reconnaît au suffixe de son fichier : `*.route.ts`, `*.node.ts`, `*.table.ts`, `*.provider.ts`, `*.hook.ts`. Tout autre fichier est du code libre. Seul `extension.ts` est obligatoire.

## 2. Dire qui elle est : `extension.ts`

<!-- example: fixtures/guide/extension.ts -->

```ts
import { defineExtension, number } from "@neithly-com/sdk";

// The only file an extension must have: who it is, and what a person can set when adding it.
export default defineExtension({
  id: "ada/word-tools",
  name: "Word tools",
  version: "0.1.0",
  description: "Counts the words of a text and keeps notes about them.",
  license: "MIT",
  icon: "assets/icon.png",
  targets: ["nestjs"],
  settings: {
    // A setting is asked when the extension is added, and read as `settings.perMinute` in the code.
    perMinute: number("Words read in a minute", { default: 230 }),
  },
  exclude: ["**/*.test.ts"],
});
```

Écrivez `neithly.d.ts` une fois : il donne son type à `settings` dans chaque fonction.

<!-- example: fixtures/guide/neithly.d.ts -->

```ts
import type extension from "./extension";

// Written once: it gives `settings` its type in every handler. No project receives this file.
declare module "@neithly-com/sdk" {
  interface Register {
    extension: typeof extension;
  }
}
```

## 3. Ajouter une route

<!-- example: fixtures/guide/src/hello.route.ts -->

```ts
import { route } from "@neithly-com/sdk";
import { z } from "zod";

// A route is found by its suffix, `.route.ts`: it needs no registration.
export default route.get(
  "/word-tools/hello",
  // `access` is required: "public", "key" (the key of the app) or "user" (someone signed in).
  { access: "public", summary: "Says hello", output: { text: z.string() } },
  () => ({ text: "Hello" }),
);
```

## 4. Ajouter un nœud de l'éditeur

<!-- example: fixtures/guide/src/count-words.node.ts -->

```ts
import { field, node } from "@neithly-com/sdk";
import { z } from "zod";

// A node is a block of the workflow editor: its inputs become fields, its output feeds the next step.
export default node(
  "Count the words of a text",
  {
    description: "Gives the number of words, and the minutes it takes to read them.",
    icon: "book-open",
    input: { text: field("Text", z.string()) },
    output: { words: z.number(), minutes: z.number() },
  },
  ({ input, settings }) => {
    const words = input.text.split(/\s+/).filter(Boolean).length;
    // `settings` is what was chosen when the extension was added.
    return { words, minutes: Math.ceil(words / settings.perMinute) };
  },
);
```

## 5. Ajouter une table

<!-- example: fixtures/guide/src/notes.table.ts -->

```ts
import { table } from "@neithly-com/sdk/table";
import { integer, text, timestamp, uuid } from "drizzle-orm/pg-core";

// A table is a Drizzle table. The tool puts the name of the extension before `notes` in the project.
export const notes = table("notes", {
  id: uuid().primaryKey().defaultRandom(),
  text: text().notNull(),
  words: integer().notNull(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});
```

## 6. L'essayer

```bash
pnpm neithly-studio extension dev
```

Elle construit un projet de test dans `.neithly-studio/dev-project`, y installe votre extension, redémarre à chaque enregistrement et donne un Postgres embarqué à une extension qui a des tables.

## 7. La contrôler

```bash
pnpm neithly-studio extension check
```

Trois niveaux : les fichiers, un build dans un projet témoin, puis vos tests (le script `test` de votre `package.json`). `--level files|build|tests` n'en lance qu'un.

## 8. La publier

Validez et poussez votre dépôt sur GitHub, puis :

```bash
pnpm neithly-studio extension publish
```

Elle contrôle, montre ce qu'elle va faire, demande `Continue? [y/N]`, puis pose l'étiquette de la version, crée la release et, la première fois, ouvre une pull request qui inscrit l'extension au registre. `--dry-run` montre seulement le plan ; `--yes` saute la question. Relancez-la après un échec : elle reprend où elle s'était arrêtée.

## Suite

- [Créer une extension](create-an-extension.md)
- [SDK d'extension](../reference/extensions.md)
