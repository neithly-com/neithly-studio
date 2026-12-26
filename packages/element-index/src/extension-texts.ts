import { type Texts, translate, type Translations } from "@repo/words";

import type { IndexedFile, IndexedNode } from "./types";

/** Where an extension of the project says its language, and translates the texts of its code. */
export const EXTENSION_TEXTS = /^packages\/([^/]+--[^/]+)\/(?:package|locales\/([a-z]{2}))\.json$/;

/** The language or the translations a file of an extension gives; nothing of one that is not JSON. */
export function readTexts(path: string, text: string): IndexedFile["texts"] {
  const [, extension, language] = EXTENSION_TEXTS.exec(path) ?? [];
  if (extension === undefined) return undefined;
  let content: Record<string, unknown>;
  try {
    content = (JSON.parse(text) ?? {}) as Record<string, unknown>;
  } catch {
    return undefined;
  }
  if (language === undefined) {
    const said = content["neithly-studio"] as { language?: unknown } | undefined;
    return typeof said?.language === "string" ? { extension, base: said.language } : undefined;
  }
  // The deeper ones are the keys of its screens.
  const translated = Object.entries(content).filter(
    (each): each is [string, string] => typeof each[1] === "string",
  );
  return { extension, translations: { [language]: Object.fromEntries(translated) } };
}

/** Gives a node its texts in each language of the console, from the `locales/` of its extension. */
export function translatorOf(read: IndexedFile[]) {
  const said = read.flatMap((file) => file.texts ?? []);
  return (node: IndexedNode): IndexedNode => {
    const own = said.filter((each) => each.extension === node.extension);
    if (own.length === 0) return node;
    const base = own.find((each) => each.base !== undefined)?.base;
    const translations: Translations = Object.assign({}, ...own.map((each) => each.translations));
    // `{ en, fr }` written in the code says both already.
    const say = (texts: Texts) =>
      texts.en === texts.fr ? translate(texts.en, translations, base) : texts;
    return {
      ...node,
      ...(node.label ? { label: say(node.label) } : {}),
      ...(node.description ? { description: say(node.description) } : {}),
      ...(node.fieldLabels
        ? {
            fieldLabels: Object.fromEntries(
              Object.entries(node.fieldLabels).map(([name, texts]) => [name, say(texts)]),
            ),
          }
        : {}),
    };
  };
}
