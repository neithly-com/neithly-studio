// A refusal of the API reaches the console as a code (#1730): one that nothing says in the
// console's languages would show in English, whatever the language asked for.
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";

import { describe, expect, it } from "vitest";

const API = import.meta.dirname;
const WEB = join(API, "../../web/src");
const LANGUAGES = ["en", "fr"];

function sources(folder: string, skip: (path: string) => boolean): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (skip(path)) return [];
    if (entry.isDirectory()) return sources(path, skip);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

const notTest = (path: string) => /\.test\.|generated|node_modules/.test(path);

/** The `problem` codes the API sends: `refuse.x("code", …)` and `problem: "code"`. */
function codesOfApi() {
  const codes = new Map<string, string>();
  for (const file of sources(API, notTest)) {
    const text = readFileSync(file, "utf8");
    for (const found of text.matchAll(/refuse\.\w+\(\s*"([a-z0-9_]+)"|problem: "([a-z0-9_]+)"/g)) {
      codes.set((found[1] ?? found[2])!, relative(API, file));
    }
  }
  return codes;
}

function refusalsIn(language: string): string[] {
  const file = join(WEB, "locales", language, "errors.json");
  const words = JSON.parse(readFileSync(file, "utf8")) as { refusal: Record<string, string> };
  return Object.keys(words.refusal);
}

describe("the refusals of the API", () => {
  it("are each said by the console in its languages, or by the screen that shows them", () => {
    const screens = sources(WEB, notTest)
      .map((file) => readFileSync(file, "utf8"))
      .join("\n");
    for (const language of LANGUAGES) {
      const said = new Set(refusalsIn(language));
      const unsaid = [...codesOfApi()]
        .filter(([code]) => !said.has(code) && !screens.includes(`"${code}"`))
        .map(([code, file]) => `${code} (${file})`);
      expect(unsaid, language).toEqual([]);
    }
  });
});
