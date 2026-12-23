import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

// A guide that tells people to import from `#src/…` names a file of the API a project is made
// with. A wrong path is an instruction that cannot be followed (the `#src/workflows` of
// `write-any-code` once was): this says when one points nowhere.

const root = join(import.meta.dirname, "../../..");
const api = join(root, "packages/generator/base/apps/api/src");

// Written in the project by the tool on each change of an extension, so not part of the base.
const WRITTEN_BY_THE_TOOL = new Set(["#src/extensions"]);

function pagesIn(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? pagesIn(join(folder, entry.name))
      : entry.name.endsWith(".md")
        ? [join(folder, entry.name)]
        : [],
  );
}

describe("the #src imports of the user guide", () => {
  it("name files the base of the API has", () => {
    const missing: string[] = [];
    let seen = 0;
    for (const page of pagesIn(join(root, "docs/user"))) {
      for (const [path] of readFileSync(page, "utf8").matchAll(/#src\/[\w./-]*[\w-]/g)) {
        if (WRITTEN_BY_THE_TOOL.has(path)) continue;
        seen += 1;
        const file = join(api, path.slice("#src/".length));
        if (![`${file}.ts`, join(file, "index.ts")].some((candidate) => existsSync(candidate))) {
          missing.push(`${page.slice(root.length + 1)}: ${path}`);
        }
      }
    }
    expect(seen).toBeGreaterThan(0);
    expect(missing).toEqual([]);
  });
});
