import { z } from "zod";

/**
 * The table of what a removal closes (ADR 0091, mockup 9a), read from a document of the extension,
 * a plain `.json` file of its `data/` folder: no code of the extension runs. `path` goes down the
 * document, each `*` taking every key of the object at that level; a row is a match for which every
 * `when` holds. `$` stands for the value matched, any other path starts at the root of the document.
 * Browser-safe.
 */
const KEY = /^[A-Za-z0-9_-]+$/;
const segment = z.string().regex(/^(\*|[A-Za-z0-9_-]+)$/);
const wordsOf = z.union([
  z.string().min(1).max(100),
  z.strictObject({ key: z.string().max(100) }),
  z.record(z.string().regex(/^[a-z]{2}$/), z.string().min(1).max(100)),
]);

export const MAX_LIST_ROWS = 200;

export const removalListSchema = z.strictObject({
  /** The file of the document, in `data/` of the package of the extension. */
  document: z.string().regex(/^[a-z0-9][a-z0-9-]*\.json$/),
  /** `rules.*.*.*`: at most five levels. */
  path: z
    .string()
    .max(100)
    .refine(
      (path) =>
        path.split(".").length <= 5 && path.split(".").every((s) => segment.safeParse(s).success),
      {
        message: "A path of at most five names or *, joined by dots",
      },
    ),
  /** All must hold. `$` is the value matched; `equals` is compared to what is at the path. */
  when: z
    .array(
      z.strictObject({
        path: z.string().regex(/^(\$|[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+)*)$/),
        equals: z.union([z.boolean(), z.string().max(100)]),
      }),
    )
    .max(5)
    .default([]),
  columns: z
    .array(
      z.union([
        /** What the row holds: the key matched at the n-th `*` (from 1), or `value`, read by an id in a list. */
        z.strictObject({
          title: wordsOf,
          capture: z.union([z.int().min(1).max(5), z.literal("value")]),
          lookup: z
            .strictObject({
              /** The list of the document, `roles`, whose entries carry `match` and `show`. */
              path: z.string().regex(/^[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+)*$/),
              match: z.string().regex(KEY),
              show: z.string().regex(KEY),
            })
            .optional(),
        }),
        /** The same words on every row. */
        z.strictObject({ title: wordsOf, text: wordsOf }),
      ]),
    )
    .min(1)
    .max(4),
});
export type RemovalList = z.infer<typeof removalListSchema>;

/** The list once its words are read in each language (what the lock keeps). */
export type LockedRemovalList = Omit<RemovalList, "columns"> & {
  columns: (
    | {
        title: Record<string, string>;
        capture: number | "value";
        lookup?: { path: string; match: string; show: string };
      }
    | { title: Record<string, string>; text: Record<string, string> }
  )[];
};

type Cell = string | Record<string, string>;

const at = (root: unknown, path: string): unknown =>
  path
    .split(".")
    .reduce<unknown>(
      (value, key) =>
        value !== null && typeof value === "object"
          ? (value as Record<string, unknown>)[key]
          : undefined,
      root,
    );

/**
 * The rows the document gives: one per match of `path` for which every `when` holds. A cell is the
 * key or value matched, an id read as a name in a list of the document, or the same words on every
 * row (by language). Nothing when the document is not valid JSON, and at most `MAX_LIST_ROWS`.
 */
export function closedRows(list: LockedRemovalList, source: string): Cell[][] {
  let root: unknown;
  try {
    root = JSON.parse(source);
  } catch {
    return [];
  }
  const rows: Cell[][] = [];
  const walk = (value: unknown, names: string[], keys: string[]) => {
    if (rows.length >= MAX_LIST_ROWS) return;
    const [name, ...rest] = names;
    if (name === undefined) {
      const holds = list.when.every(
        (each) => (each.path === "$" ? value : at(root, each.path)) === each.equals,
      );
      if (!holds) return;
      rows.push(
        list.columns.map((column): Cell => {
          if ("text" in column) return column.text;
          const found = column.capture === "value" ? value : keys[column.capture - 1];
          const id = typeof found === "string" || typeof found === "number" ? String(found) : "";
          const lookup = column.lookup;
          if (lookup === undefined) return id;
          const entries = at(root, lookup.path);
          const entry = Array.isArray(entries)
            ? entries.find(
                (each) => (each as Record<string, unknown> | null)?.[lookup.match] === id,
              )
            : undefined;
          const shown = (entry as Record<string, unknown> | undefined)?.[lookup.show];
          return typeof shown === "string" ? shown : id;
        }),
      );
      return;
    }
    if (value === null || typeof value !== "object" || Array.isArray(value)) return;
    const object = value as Record<string, unknown>;
    if (name === "*") {
      for (const key of Object.keys(object)) walk(object[key], rest, [...keys, key]);
    } else if (name in object) walk(object[name], rest, keys);
  };
  walk(root, list.path.split("."), []);
  return rows;
}
