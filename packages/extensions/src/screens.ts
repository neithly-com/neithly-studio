import { z } from "zod";

/**
 * The screens of an extension (ADR 0090): data the console reads and draws with a closed vocabulary,
 * `ui@1`. Nothing here runs code of an extension. Browser-safe.
 */

/** Slot ids look like `permissions#matrix.column@1`, or `ui.settings@1` for those of the tool. */
const SLOT = /^([a-z][a-z0-9-]*#)?[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)+@[1-9][0-9]*$/;

export const UI_VERSION = 1;

/**
 * Words the screen shows, never markup: one text, or one per language (`{ "en": "…", "fr": "…" }`),
 * of which the console takes its own language, then English.
 */
const words = z.string().min(1).max(200);
const text = z.union([words, z.record(z.string().regex(/^[a-z]{2}$/), words)]);
export type Words = string | Record<string, string>;

/** The text in the language of the console, else English, else the first one given. */
export function sayIn(language: string, said: Words): string {
  if (typeof said === "string") return said;
  return said[language] ?? said.en ?? Object.values(said)[0] ?? "";
}

/** Components of `ui@1`. Add one only with a new version of the vocabulary or a compatible field. */
const component: z.ZodType<Component> = z.lazy(() =>
  z.discriminatedUnion("type", [
    z.object({ type: z.literal("text"), text }),
    z.object({ type: z.literal("heading"), text, level: z.int().min(1).max(3).default(2) }),
    z.object({
      type: z.literal("stack"),
      direction: z.enum(["row", "column"]).default("column"),
      children: z.array(component).max(50),
    }),
    z.object({
      type: z.literal("field"),
      document: z.string().min(1),
      path: z.string().min(1).max(200),
      label: text,
      control: z.enum(["text", "toggle", "select", "number"]),
      options: z
        .array(z.object({ value: z.string(), label: text }))
        .max(100)
        .optional(),
    }),
    z.object({
      type: z.literal("slot"),
      at: z.string().regex(SLOT),
      mode: z.enum(["multiple", "single"]).default("multiple"),
    }),
  ]),
);

export type Component =
  | { type: "text"; text: Words }
  | { type: "heading"; text: Words; level: number }
  | { type: "stack"; direction: "row" | "column"; children: Component[] }
  | {
      type: "field";
      document: string;
      path: string;
      label: Words;
      control: "text" | "toggle" | "select" | "number";
      options?: { value: string; label: Words }[] | undefined;
    }
  | { type: "slot"; at: string; mode: "multiple" | "single" };

/** What a screen is plugged in: a page of the project, a tab of an element, a panel, a setting. */
export const SCREEN_SLOTS = [
  "ui.project-page@1",
  "ui.element-tab@1",
  "ui.block-panel@1",
  "ui.settings@1",
] as const;

export const screen = z.object({
  ui: z.literal(UI_VERSION),
  id: z.string().regex(/^[a-z][a-z0-9-]*$/),
  title: text,
  at: z.string().regex(SLOT),
  /** Lower first; the same rank is ordered by the name of the extension. */
  rank: z.int().min(0).max(100).default(50),
  body: z.array(component).max(50),
});
export type Screen = z.infer<typeof screen>;

/** A file of data an extension owns, in `packages/<key>/data/`, with the shape it must keep. */
export const documentDeclaration = z.object({
  id: z.string().regex(/^[a-z][a-z0-9-]*$/),
  file: z.string().regex(/^[a-z0-9][a-z0-9-]*\.json$/, "A plain file name in data/, no folder"),
  /** A JSON Schema is not used: the reader checks documents with the extension's own zod schema. */
  default: z.json(),
  maxBytes: z.int().positive().max(1_000_000).default(100_000),
});
export type DocumentDeclaration = z.infer<typeof documentDeclaration>;

/** A slot an extension opens in its own screen, for others to fill. */
export const slotDeclaration = z.object({
  id: z.string().regex(SLOT),
  mode: z.enum(["multiple", "single"]).default("multiple"),
});
export type SlotDeclaration = z.infer<typeof slotDeclaration>;

export type ScreenProblem = { file: string; message: string };

/**
 * Reads the screens of an extension from the text of its files, as they are in the changes. A file
 * that is not valid is a problem to show, never a screen half drawn, and never ignored.
 */
export function readScreens(files: Record<string, string>): {
  screens: Screen[];
  problems: ScreenProblem[];
} {
  const screens: Screen[] = [];
  const problems: ScreenProblem[] = [];
  for (const [file, source] of Object.entries(files)) {
    if (!file.endsWith(".screen.json")) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(source);
    } catch {
      problems.push({ file, message: "Not valid JSON" });
      continue;
    }
    const result = screen.safeParse(parsed);
    if (result.success) screens.push(result.data);
    else problems.push({ file, message: z.prettifyError(result.error) });
  }
  return { screens, problems };
}

/** Where a path of a document points: no `..`, no empty part, and a limited depth (ADR 0090). */
export function isSafeDocumentPath(path: string): boolean {
  const parts = path.split(".");
  return parts.length <= 8 && parts.every((part) => /^[A-Za-z0-9_-]+$/.test(part));
}

export const MAX_DOCUMENT_BYTES = 100_000;
const FORBIDDEN_KEYS = new Set(["__proto__", "prototype", "constructor"]);

/**
 * What a screen may write into a document of its extension (ADR 0090): plain JSON of limited size
 * and depth, no key that reaches a prototype. It does not decide what the values mean: the
 * extension's own code reads them where they are used.
 */
export function documentProblem(value: unknown): string | undefined {
  const text = JSON.stringify(value);
  if (text === undefined) return "Not JSON";
  if (new TextEncoder().encode(text).length > MAX_DOCUMENT_BYTES) return "Too large";
  const walk = (here: unknown, depth: number): string | undefined => {
    if (depth > 8) return "Too deep";
    if (here === null || typeof here !== "object") return undefined;
    for (const [key, inner] of Object.entries(here)) {
      if (FORBIDDEN_KEYS.has(key)) return `The key ${key} is not allowed`;
      const found = walk(inner, depth + 1);
      if (found) return found;
    }
    return undefined;
  };
  return walk(value, 0);
}

/** The file of a document: one plain `.json` name, inside `data/` of the package, nothing else. */
export const DOCUMENT_FILE = /^[a-z0-9][a-z0-9-]*\.json$/;
