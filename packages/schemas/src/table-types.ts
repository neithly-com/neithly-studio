import { z } from "zod";

import { branchNameSchema } from "./repository";

/**
 * A table of the project given a type (ADR 0100), and the columns that answer what the extensions
 * ask of it. What is matched already stays, and need not be said again.
 */
export const tableMatchSchema = z.object({
  /** `users`, or the type of an extension by its key and its name: `acme--teams:groups`. */
  type: z.string().max(200),
  /** The table by its name in the database, or the name of one to create. */
  table: z.union([
    z.strictObject({ name: z.string().min(1).max(100) }),
    z.strictObject({ create: z.string().min(1).max(63) }),
  ]),
  /** The column of the identifier: the primary key when left out. */
  id: z.string().max(100).optional(),
  /** The columns of the display name of a person, in order. */
  name: z.array(z.string().max(100)).max(10).optional(),
  /**
   * By the key of the extension that asks, then by the name of what it asks: a column of the table, a
   * new one to add, or null for none, when it is optional.
   */
  columns: z
    .record(
      z.string().max(100),
      z.record(
        z.string().max(100),
        z.union([
          z.strictObject({ column: z.string().min(1).max(100) }),
          z.strictObject({ create: z.string().min(1).max(63) }),
          z.null(),
        ]),
      ),
    )
    .default({}),
});
export type TableMatch = z.output<typeof tableMatchSchema>;

/**
 * A text of an extension in the other languages of its `locales/`, by language (ADR 0100). Optional
 * everywhere: the console may talk to an older tool, and a language with no key has none.
 */
export const translationsSchema = z.record(z.string(), z.string());

/** What the extensions ask of the tables of a project, by type, as the preview says it. */
export const askedTypesSchema = z.array(
  z.object({
    type: z.string(),
    label: z.string(),
    labels: translationsSchema.optional(),
    /** The extension that brings the type; null for that of the tool, the people. */
    extension: z.object({ key: z.string(), name: z.string() }).nullable(),
    /** For one table of the project only. */
    unique: z.boolean(),
    asked: z.array(
      z.object({
        extension: z.object({ key: z.string(), name: z.string() }),
        columns: z.array(
          z.object({
            name: z.string(),
            label: z.string(),
            labels: translationsSchema.optional(),
            /** The function of Drizzle that writes it (`text`), or `link` for the identifier of a row. */
            kind: z.string(),
            /** The type a `link` points at, as `type` names it; `self` for the same table. */
            to: z.string().optional(),
            optional: z.boolean(),
            unique: z.boolean(),
            ignoreCase: z.boolean(),
          }),
        ),
      }),
    ),
    /** The tables that have it, as adding would leave them. */
    tables: z.array(
      z.object({
        table: z.string(),
        id: z.string(),
        name: z.array(z.string()),
        columns: z.record(z.string(), z.record(z.string(), z.string())),
      }),
    ),
  }),
);
/** The types the tables of a branch may have, drafts included: that of the people is always there. */
export const tableTypesSchema = z.object({ branch: z.string(), types: askedTypesSchema });
export type TableTypes = z.infer<typeof tableTypesSchema>;

/** Changing what a table is for: the type it leaves, the one it takes, or its columns matched again. */
export const setTableTypeSchema = z.object({
  branch: branchNameSchema,
  leaves: z.object({ type: z.string().max(200), table: z.string().max(100) }).optional(),
  match: tableMatchSchema.optional(),
});
export type SetTableType = z.infer<typeof setTableTypeSchema>;
export const changedTableTypeSchema = z.object({
  branch: z.string(),
  /** The files saved as drafts. */
  files: z.array(z.string()),
});
