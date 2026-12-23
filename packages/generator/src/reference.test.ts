import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

// What the tool adds to the code of a project is written in the Reference of the user guide, by
// hand: these tests say when an addition was not written there.

const root = join(import.meta.dirname, "../../..");
const base = join(root, "packages/generator/base");

const read = (path: string) => readFileSync(path, "utf8");

const reference = (folder: string) =>
  readdirSync(join(root, folder))
    .map((page) => read(join(root, folder, page)))
    .join("\n");

/** The names of the `export { … } from` of a module, its types left out. */
const exportedBy = (source: string) =>
  [...source.matchAll(/^export \{([^}]*)\}/gm)]
    .flatMap(([, names]) => (names ?? "").split(","))
    .map((name) => name.trim())
    .filter((name) => name !== "" && !name.startsWith("type "));

// What an application uses to run the engine or to read what it recorded, not to write a workflow.
const INTERNAL = new Set([
  "beatInstance",
  "createInstanceBeat",
  "forgetInstance",
  "INSTANCE_BEAT_MS",
  "INSTANCE_FORGOTTEN_MS",
  "INSTANCE_RUNNING_MS",
  "readInstances",
  "MASK",
  "MAX_BREAKPOINTS",
  "TestTools",
]);

/** What a module of an application exports to be written in its code, constants left out. */
const declaredBy = (path: string) =>
  [...read(join(base, path)).matchAll(/^export (?:const|function) (\w+)/gm)]
    .map(([, name]) => name as string)
    .filter((name) => !/^[A-Z_]+$/.test(name));

/** The code of a page, where a name must be: in prose, `step` or `lock` are words like others. */
const codeOf = (pages: string) =>
  [...pages.matchAll(/```[\s\S]*?```|`[^`\n]+`/g)].map(([code]) => code).join("\n");

const named = {
  "of @repo/workflow": exportedBy(read(join(base, "packages/workflow/src/index.ts"))).filter(
    (name) => !INTERNAL.has(name),
  ),
  "of the decorators and calls of an API": [
    "api-key.guard",
    "user.guard",
    "apps-secret.guard",
    "apps",
  ]
    .flatMap((file) => declaredBy(`apps/api/src/apps/${file}.ts`))
    .filter((name) => name !== "appUrlVariable"),
  "variables of an API": [
    ...read(join(base, "apps/api/.env.example")).matchAll(/^([A-Z][A-Z_]+)=/gm),
  ].map(([, name]) => name as string),
  "commands of a project": Object.keys(
    (JSON.parse(read(join(base, "package.json"))) as { scripts: Record<string, string> }).scripts,
  ).map((script) => `pnpm ${script}`),
};

describe.each(["docs/user/reference", "docs/user/fr/reference"])("%s", (folder) => {
  const code = codeOf(reference(folder));

  it.each(Object.entries(named))("says every name %s", (_what, names) => {
    expect(names.length).toBeGreaterThan(5);
    const written = (name: string) => new RegExp(`(?<![\\w.-])${name}(?![\\w-])`).test(code);
    expect(names.filter((name) => !written(name))).toEqual([]);
  });
});
