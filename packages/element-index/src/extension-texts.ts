import { type Texts, translate, type Translations } from "@repo/words";

import type { IndexedExtensionWorkflow } from "./extension-elements";
import type { IndexedEvent, IndexedFile, IndexedNode } from "./types";

/** Where an extension of the project says its language, and translates the texts of its code. */
export const EXTENSION_TEXTS = /^packages\/([^/]+--[^/]+)\/(?:package|locales\/([a-z]{2}))\.json$/;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

/** The language or the translations a file of an extension gives; nothing of one that is not JSON. */
export function readTexts(path: string, text: string): IndexedFile["texts"] {
  const [, extension, language] = EXTENSION_TEXTS.exec(path) ?? [];
  if (extension === undefined) return undefined;
  let content: unknown;
  try {
    content = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (!isObject(content)) return undefined;
  if (language === undefined) {
    const said = content["neithly-studio"];
    return isObject(said) && typeof said.language === "string"
      ? { extension, base: said.language }
      : undefined;
  }
  // The deeper ones are the keys of its screens.
  const translated = Object.entries(content).filter(
    (each): each is [string, string] => typeof each[1] === "string",
  );
  return { extension, translations: { [language]: Object.fromEntries(translated) } };
}

/** Gives a node, an event or a workflow its texts in each language of the console, from the `locales/` of its extension. */
export function translatorOf(read: IndexedFile[]) {
  const said = read.flatMap((file) => file.texts ?? []);
  return <T extends IndexedNode | IndexedEvent | IndexedExtensionWorkflow>(element: T): T => {
    const own = said.filter((each) => each.extension === element.extension);
    if (own.length === 0) return element;
    const base = own.find((each) => each.base !== undefined)?.base;
    const translations: Translations = Object.assign({}, ...own.map((each) => each.translations));
    // `{ en, fr }` written in the code says both already.
    const say = (texts: Texts) =>
      texts.en === texts.fr ? translate(texts.en, translations, base) : texts;
    return {
      ...element,
      ...(element.label ? { label: say(element.label) } : {}),
      // The description of an event is a plain text, not one of an extension.
      ...(element.kind === "node" && element.description
        ? { description: say(element.description) }
        : {}),
      ...(element.kind === "node" && element.fieldLabels
        ? {
            fieldLabels: Object.fromEntries(
              Object.entries(element.fieldLabels).map(([name, texts]) => [name, say(texts)]),
            ),
          }
        : {}),
    };
  };
}
