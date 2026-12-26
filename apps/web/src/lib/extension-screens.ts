import {
  type ExtensionScreen,
  type ExtensionScreenComponent,
  extensionScreenSchema,
  type Messages,
} from "@repo/schemas";

import type { ExtensionScreens } from "#src/api/generated/api.schemas";

/**
 * The screens extensions bring, as the console uses them (ADR 0090). What the API sends is checked
 * again here with the format of the vocabulary, so that the page never draws what it does not know.
 */

export interface ScreenOf {
  extension: string;
  screen: ExtensionScreen;
  /** The texts of its extension by language, for the keys its screens use. */
  messages: Messages;
}

/** The screens that are valid, in the order of their slot: lower rank first, then the extension. */
export function validScreens(read: ExtensionScreens): ScreenOf[] {
  return read.screens
    .flatMap(({ extension, screen }) => {
      const parsed = extensionScreenSchema.safeParse(screen);
      const messages = read.locales.find((each) => each.extension === extension)?.messages ?? {};
      return parsed.success ? [{ extension, screen: parsed.data, messages }] : [];
    })
    .toSorted(
      (a, b) =>
        a.screen.rank - b.screen.rank ||
        (a.extension < b.extension ? -1 : a.extension > b.extension ? 1 : 0),
    );
}

/** What fills a slot, in its order; a `single` slot takes the first and leaves the rest out. */
export function filling(screens: readonly ScreenOf[], at: string, mode: "multiple" | "single") {
  const found = screens.filter((each) => each.screen.at === at);
  return mode === "single" ? found.slice(0, 1) : found;
}

export const PROJECT_PAGE_SLOT = "ui.project-page@1";

/** The folder of the data of an extension, where its documents live and it alone may write. */
export const dataPath = (extension: string, file: string) => `packages/${extension}/data/${file}`;

const FORBIDDEN = new Set(["__proto__", "prototype", "constructor"]);

/** Reads a value of a document by its path (`rules.0.read`), `undefined` where nothing is. */
export function readAt(document: unknown, path: string): unknown {
  let here = document;
  for (const part of path.split(".")) {
    if (FORBIDDEN.has(part) || here === null || typeof here !== "object") return undefined;
    here = Object.hasOwn(here, part) ? (here as Record<string, unknown>)[part] : undefined;
  }
  return here;
}

/** A copy of the document with the value set at the path; the parts that are missing are made. */
export function writeAt(document: unknown, path: string, value: unknown): unknown {
  const [head, ...rest] = path.split(".");
  if (head === undefined || FORBIDDEN.has(head)) throw new Error("A path that is not allowed");
  const base: Record<string, unknown> | unknown[] =
    document !== null && typeof document === "object"
      ? Array.isArray(document)
        ? [...document]
        : { ...(document as Record<string, unknown>) }
      : /^\d+$/.test(head)
        ? []
        : {};
  const key = Array.isArray(base) ? Number(head) : head;
  const inner = (base as Record<string | number, unknown>)[key];
  (base as Record<string | number, unknown>)[key] =
    rest.length === 0
      ? value
      : writeAt(Object.hasOwn(base, key) ? inner : undefined, rest.join("."), value);
  return base;
}

export type { ExtensionScreenComponent };

/** Whether the extension named by a `when` is installed here: it brings a screen or a document. */
export function isInstalled(
  where: {
    screens: readonly { extension: string }[];
    documents: readonly { extension: string }[];
  },
  when: { extension: string } | undefined,
) {
  return (
    when === undefined ||
    where.screens.some((each) => each.extension === when.extension) ||
    where.documents.some((each) => each.extension === when.extension)
  );
}

/** The folder of a package an extension brought: `packages/<owner>--<name>/`. */
export const EXTENSION_PACKAGE = /^packages\/[^/]+--[^/]+\//;
