# Write an extension, from the first command to the publication

This guide follows one extension, `ada/word-tools`, from an empty folder to its release. Every code example is a real file of `fixtures/guide`: the CI type-checks it against the SDK, and a test fails if this page and the file differ.

## Before you start

- `check` and `dev` build a test project with pnpm and the Node version it asks for: they need pnpm, and network access to the npm registry and to the place pnpm downloads Node from (`nodejs.org`, or `unofficial-builds.nodejs.org` for some platforms). Behind a firewall, allow those hosts or install the Node version the message names yourself.
- `@neithly-com/sdk` and `neithly-studio` are not on npm yet. Until they are, ask the person who gave you this guide for the two `.tgz` files (step 1 says where they go).

## 1. Start

Until the packages are on npm, run `init` from the repository of the tool, as in [Create an extension](create-an-extension.md):

```bash
pnpm neithly-studio extension init word-tools --id ada/word-tools --model nodes
cd word-tools
```

Then `npm install` there (until the packages are on npm, `npm install -D` with the two `.tgz` files instead).

Run the commands of this guide as `npx neithly-studio extension <command>` in the folder (the folder's `package.json` also has the scripts `build`, `check` and `test`).

`init` writes `extension.ts`, `neithly.d.ts`, `package.json`, a placeholder icon and example files (`src/make-address.node.ts`, `src/count-words.node.ts`, a test). The examples below replace them: delete the ones you do not keep. `extension.json` and `plans/` are written by `extension build` from your code, so commit them but do not edit them. Everything an extension contributes is found by the suffix of its file: `*.route.ts`, `*.node.ts`, `*.table.ts`, `*.provider.ts`, `*.hook.ts`. Any other file is free code. Only `extension.ts` is required.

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

`init` already wrote `neithly.d.ts`: it gives `settings` its type in every handler. It looks like this.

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

Before you make a table, ask whether the project already has one for what you need: the people who sign in (`users.with` asks the project for a column such as the e-mail) or a type of table your extension brings (`tableType`, ADR 0100, with `optional: true` when a project may do without it). A table of your own is for what only your extension knows, like the notes below: a counter, a cache, a marker, the link between two rows. Never copy into your table what a person's row or a table of the project already holds.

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

## 6. Share a function, or use one of another extension

<!-- example: fixtures/guide/public.ts -->

```ts
// The one file other extensions can import: what it exports is what you share, the rest stays yours.

/** The number of words of a text. */
export const countWords = (text: string) => text.split(/\s+/).filter(Boolean).length;
```

Once yours is on the marketplace, the author of another extension brings it with its types and its comments:

```bash
npx neithly-studio extension add ada/word-tools
```

They then write `import { countWords } from "#extensions/ada/word-tools"`, and `build` notes that their extension needs yours. To try both before the first release, `extension add ada/word-tools --from ../word-tools` reads your folder, and `dev` finds yours beside theirs. To do without an extension that may be missing, see [Functions of another extension](../reference/extensions.md#functions-of-another-extension).

## 7. Try it

```bash
npx neithly-studio extension dev
```

It builds a test project in `.neithly-studio/dev-project`, installs your extension there, restarts when you save, and gives the database of a table extension an embedded Postgres. It prints the address of the application when it is ready: call your route there, for example `curl <address>/word-tools/hello`. `--set perMinute=200` gives a setting a value, and `--port` chooses the port.

## 8. Check it

```bash
npx neithly-studio extension check
```

Three levels: the files, a build in a witness project, then your tests (the `test` script of your `package.json`). `--level files|build|tests` runs one.

## 9. Publish it

Commit and push your repository to GitHub, then:

```bash
npx neithly-studio extension publish
```

It checks, shows what it will do, asks `Continue? [y/N]`, then tags the version, makes the release and, the first time, opens a pull request that lists the extension in the registry. `--dry-run` only shows the plan; `--yes` skips the question. Run it again after a failure: it takes up where it stopped.

## Next

- [Create an extension](create-an-extension.md)
- [Extension SDK](../reference/extensions.md)
