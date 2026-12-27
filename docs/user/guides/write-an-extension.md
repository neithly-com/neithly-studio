# Write an extension, from the first command to the publication

This guide follows one extension, `ada/word-tools`, from an empty folder to its release. Every code block marked "from `fixtures/guide`" is a real file: the CI type-checks it against the SDK, and a test fails if this page and the file differ.

## 1. Start

```bash
pnpm neithly-studio extension init word-tools --id ada/word-tools --model nodes
cd word-tools && npm install
```

`init` writes `extension.json`'s source, `extension.ts`, a placeholder icon and examples. Everything an extension contributes is found by the suffix of its file: `*.route.ts`, `*.node.ts`, `*.table.ts`, `*.provider.ts`, `*.hook.ts`. Any other file is free code. Only `extension.ts` is required.

## 2. Say who it is: `extension.ts`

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

Write `neithly.d.ts` once: it gives `settings` its type in every handler.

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

## 3. Add a route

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

## 4. Add a node of the editor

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

## 5. Add a table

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

## 6. Try it

```bash
pnpm neithly-studio extension dev
```

It builds a test project in `.neithly-studio/dev-project`, installs your extension there, restarts when you save, and gives the database of a table extension an embedded Postgres.

## 7. Check it

```bash
pnpm neithly-studio extension check
```

Three levels: the files, a build in a witness project, then your tests (the `test` script of your `package.json`). `--level files|build|tests` runs one.

## 8. Publish it

Commit and push your repository to GitHub, then:

```bash
pnpm neithly-studio extension publish
```

It checks, shows what it will do, asks `Continue? [y/N]`, then tags the version, makes the release and, the first time, opens a pull request that lists the extension in the registry. `--dry-run` only shows the plan; `--yes` skips the question. Run it again after a failure: it takes up where it stopped.

## Next

- [Create an extension](create-an-extension.md)
- [Extension SDK](../reference/extensions.md)
