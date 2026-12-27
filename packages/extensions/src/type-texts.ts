import { z } from "zod";

import type { PlanOperation } from "./plan";
import type { Messages } from "./screens";
import { typeName, USERS } from "./table-needs";

/**
 * The texts of an extension that have a key in its `locales/<language>.json` rather than being
 * their own key (ADR 0100, 0099): the labels of the table types it asks for, and its description.
 */

/** The languages of the console: what the tool reads of `locales/` and says of an extension. One list, so a new language is added once. */
export const CONSOLE_LANGUAGES = ["en", "fr"] as const;

/** The description of an extension in each language of its `locales/`: `{ fr: "…" }`. */
export const descriptionsSchema = z.record(
  z.string().regex(/^[a-z]{2}$/),
  z.string().min(1).max(200),
);

/** The key of the description of the extension. */
export const DESCRIPTION_KEY = "extension.description";

/** The key of the label of a type: the name of its file, `users` for the people. */
export const typeLabelKey = (type: string) => `types.${type}.label`;

/** The key of a column asked of a type, by the name its code gives it. */
export const needLabelKey = (type: string, need: string) => `types.${type}.columns.${need}`;

/**
 * What `messages` say of `key`, by language: nothing when no language does, so that the text of the
 * code is what shows. A text of a language that could not be read is not in `messages`.
 */
export function translationsOf(
  messages: Messages,
  key: string,
): Record<string, string> | undefined {
  const found = Object.entries(messages).flatMap(([language, texts]) => {
    const text = texts[key];
    return text === undefined ? [] : [[language, text] as const];
  });
  return found.length === 0 ? undefined : Object.fromEntries(found);
}

/**
 * Every key that says a text of the plans: the label of each type they bring and of each of its
 * columns, and the columns they ask of the people. A key beside them says nothing any more.
 */
export function typeTextKeys(operations: readonly PlanOperation[]): string[] {
  return operations.flatMap((operation) => {
    if (operation.op === "people") {
      return operation.columns.map(({ name }) => needLabelKey(USERS, name));
    }
    if (operation.op !== "type") return [];
    const type = typeName(operation.file);
    return [typeLabelKey(type), ...operation.columns.map(({ name }) => needLabelKey(type, name))];
  });
}

/** Every key of these texts that something says: those of the plans, and the description. */
export const textKeysOf = (operations: readonly PlanOperation[]) => [
  DESCRIPTION_KEY,
  ...typeTextKeys(operations),
];
