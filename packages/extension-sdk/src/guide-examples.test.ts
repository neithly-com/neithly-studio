import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

const root = resolve(import.meta.dirname, "../../..");
const pages = {
  en: "docs/user/guides/write-an-extension.md",
  fr: "docs/user/fr/guides/write-an-extension.md",
};

/** Each `<!-- example: path -->` is followed by the ts block that must be that file, as is. */
function examplesOf(page: string): Array<{ file: string; code: string }> {
  const text = readFileSync(resolve(root, page), "utf8");
  const found = text.matchAll(/<!-- example: (\S+) -->\s+```ts\n([\s\S]*?)```/g);
  return [...found].map((match) => ({ file: match[1] ?? "", code: match[2] ?? "" }));
}

describe("the examples of the guide to write an extension", () => {
  for (const [language, page] of Object.entries(pages)) {
    it(`${language}: shows each example as the file the CI type-checks`, () => {
      const examples = examplesOf(page);
      expect(examples.map((example) => example.file)).toEqual([
        "fixtures/guide/extension.ts",
        "fixtures/guide/neithly.d.ts",
        "fixtures/guide/src/hello.route.ts",
        "fixtures/guide/src/count-words.node.ts",
        "fixtures/guide/src/notes.table.ts",
        "fixtures/guide/public.ts",
      ]);
      for (const { file, code } of examples) {
        expect(code, file).toBe(readFileSync(resolve(import.meta.dirname, "..", file), "utf8"));
      }
    });
  }
});
