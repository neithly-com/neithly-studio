// What the add, update and removal of an extension tell the console (#1730): each sentence is a
// code the console says in its languages, so none reaches the French console in English.
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { readMessage, TEMPLATES } from "./messages";

const WORDS = join(import.meta.dirname, "../../../apps/web/src/locales");

/** The files whose problems and warnings the console shows: they say them by `messageText`. */
const CONSOLE_FILES = [
  "apply.ts",
  "catalog.ts",
  "dependencies.ts",
  "elements.ts",
  "keep-old-code.ts",
  "keep-tables.ts",
];

describe("the messages of the tool", () => {
  it.each(["en", "fr"])("have a sentence in %s for each code", (language) => {
    const file = join(WORDS, language, "extensions.json");
    const said = (JSON.parse(readFileSync(file, "utf8")) as { serverMessages: object })
      .serverMessages;
    const lacking = Object.keys(TEMPLATES).filter((code) => !Object.hasOwn(said, code));
    expect(lacking).toEqual([]);
  });

  it("are said by a code in every file whose problems the console shows", () => {
    const unread: string[] = [];
    for (const name of CONSOLE_FILES) {
      const text = readFileSync(join(import.meta.dirname, name), "utf8");
      for (const found of text.matchAll(/(?:problems|warnings)\.push\(/g)) {
        let depth = 1;
        let end = found.index + found[0].length;
        while (end < text.length && depth > 0) {
          if (text[end] === "(") depth++;
          if (text[end] === ")") depth--;
          end++;
        }
        const call = text.slice(found.index + found[0].length, end - 1);
        // A sentence written in the code: it has to be one of the templates of `messages.ts`.
        for (const literal of call.matchAll(/`([^`]*)`|"([^"\n]*)"/g)) {
          const sentence = (literal[1] ?? literal[2] ?? "").trim();
          // What `tables.ts` says, prefixed with the table: each is a template, with the table.
          if (sentence === "${table.name}: ${problem}") continue;
          if (!sentence.includes(" ") || sentence.length < 12) continue;
          if (!readMessage(sentence.replace(/\$\{[^}]*\}/g, "X")))
            unread.push(`${name}: ${sentence}`);
        }
      }
    }
    expect(unread).toEqual([]);
  });
});
