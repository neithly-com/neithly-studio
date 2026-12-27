# Écrire une extension, de la première commande à la publication

Ce guide suit une extension, `ada/word-tools`, d'un dossier vide à sa publication. Chaque exemple de code est un vrai fichier : la CI le vérifie avec le SDK, et un test échoue si cette page et le fichier diffèrent.

## Avant de commencer

- `check` et `dev` construisent un projet de test avec pnpm et la version de Node qu'il demande : il leur faut pnpm, et l'accès réseau au registre npm et à l'endroit où pnpm télécharge Node (`nodejs.org`, ou `unofficial-builds.nodejs.org` pour certaines plateformes). Si votre réseau filtre les accès, autorisez ces hôtes ou installez vous-même la version de Node que le message nomme.
- `@neithly-com/sdk` et `neithly-studio` ne sont pas encore sur npm. En attendant, demandez les deux fichiers `.tgz` à la personne qui vous a donné ce guide (l'étape 1 dit où les mettre).

## 1. Commencer

Tant que les paquets ne sont pas sur npm, lancez `init` depuis le dépôt de l'outil, comme dans [Créer une extension](create-an-extension.md) :

```bash
pnpm neithly-studio extension init word-tools --id ada/word-tools --model nodes
cd word-tools
```

Puis `npm install` dedans (tant que les paquets ne sont pas sur npm, `npm install -D` avec les deux fichiers `.tgz` à la place).

Lancez les commandes de ce guide en `npx neithly-studio extension <commande>` dans le dossier (son `package.json` a aussi les scripts `build`, `check` et `test`).

`init` écrit `extension.ts`, `neithly.d.ts`, `package.json`, une icône provisoire et des fichiers d'exemple (`src/make-address.node.ts`, `src/count-words.node.ts`, un test). Les exemples ci-dessous les remplacent : supprimez ceux que vous ne gardez pas. `extension.json` et `plans/` sont écrits par `extension build` d'après votre code : validez-les, mais ne les modifiez pas. Tout ce qu'une extension apporte se reconnaît au suffixe de son fichier : `*.route.ts`, `*.node.ts`, `*.table.ts`, `*.provider.ts`, `*.hook.ts`. Tout autre fichier est du code libre. Seul `extension.ts` est obligatoire.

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

`init` a déjà écrit `neithly.d.ts` : il donne son type à `settings` dans chaque fonction. Il ressemble à ceci.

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

Avant de faire une table, demandez-vous si le projet en a déjà une pour votre besoin : les personnes qui se connectent (`users.with` demande au projet une colonne comme l'e-mail) ou un type de table que votre extension apporte (`tableType`, ADR 0100, avec `optional: true` quand un projet peut s'en passer). Une table à vous sert à ce que seule votre extension connaît, comme les notes ci-dessous : un compteur, un cache, un marqueur, le lien entre deux lignes. Ne recopiez jamais dans votre table ce que la ligne d'une personne ou une table du projet contient déjà.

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

## 6. Partager une fonction, ou utiliser celle d'une autre extension

<!-- example: fixtures/guide/public.ts -->

```ts
// The one file other extensions can import: what it exports is what you share, the rest stays yours.

/** The number of words of a text. */
export const countWords = (text: string) => text.split(/\s+/).filter(Boolean).length;
```

Une fois la vôtre sur le marketplace, l'auteur d'une autre extension la récupère avec ses types et ses commentaires :

```bash
npx neithly-studio extension add ada/word-tools
```

Il écrit ensuite `import { countWords } from "#extensions/ada/word-tools"`, et `build` note que son extension a besoin de la vôtre. Pour essayer les deux avant la première publication, `extension add ada/word-tools --from ../word-tools` lit votre dossier, et `dev` trouve la vôtre à côté de la sienne. Pour se passer d'une extension qui peut manquer, voir [Fonctions d'une autre extension](../reference/extensions.md#fonctions-dune-autre-extension).

## 7. L'essayer

```bash
npx neithly-studio extension dev
```

Elle construit un projet de test dans `.neithly-studio/dev-project`, y installe votre extension, redémarre à chaque enregistrement et donne un Postgres embarqué à une extension qui a des tables. Elle affiche l'adresse de l'application quand elle est prête : appelez-y votre route, par exemple `curl <adresse>/word-tools/hello`. `--set perMinute=200` donne une valeur à un réglage, et `--port` choisit le port.

## 8. La contrôler

```bash
npx neithly-studio extension check
```

Trois niveaux : les fichiers, un build dans un projet témoin, puis vos tests (le script `test` de votre `package.json`). `--level files|build|tests` n'en lance qu'un.

## 9. La publier

Validez et poussez votre dépôt sur GitHub, puis :

```bash
npx neithly-studio extension publish
```

Elle contrôle, montre ce qu'elle va faire, demande `Continue? [y/N]`, puis pose l'étiquette de la version, crée la release et, la première fois, ouvre une pull request qui inscrit l'extension au registre. `--dry-run` montre seulement le plan ; `--yes` saute la question. Relancez-la après un échec : elle reprend où elle s'était arrêtée.

## Suite

- [Créer une extension](create-an-extension.md)
- [SDK d'extension](../reference/extensions.md)
