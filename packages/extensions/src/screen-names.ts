import { z } from "zod";

/** The folder of an extension in `packages/`: its key, like `neithly-com--permissions`. */
export const EXTENSION_FOLDER = /^[a-z0-9][a-z0-9-]*$/;

/** What names a picker in the address of the page, and what names a table or a column of the app. */
export const pickerName = z.string().regex(/^[a-z][a-z0-9_]{0,29}$/);
export const columnName = z.string().regex(/^[A-Za-z_][A-Za-z0-9_]{0,62}$/);
/** A type of table of the extension whose screen it is, by its name: `groups` (ADR 0100). */
export const tableTypeName = z.string().regex(/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/);
/** The key of the extension that brings the type, when it is not the one whose screen it is. */
export const typeOwner = z.string().regex(EXTENSION_FOLDER).optional();

/**
 * The rows a picker lists (and the simulation chooses among): a table, its label column and its value,
 * or `{ tool: "people" }` for the people of the project, whatever their table is called (ADR 0100): the
 * console reads it from the types of the tables, its identifier is the value and its display name the
 * label, and `auth_users` and `name` stand in while no extension asks for the type. `{ tool: "type" }`
 * does the same for a type the extension brings, by its name: the table the project marked with it,
 * its identifier and the column that answers the need `name` (the identifier without one).
 */
export const pickedRows = z.union([
  z.strictObject({ tool: z.literal("people") }),
  z.strictObject({ tool: z.literal("type"), type: tableTypeName, extension: typeOwner }),
  z.strictObject({
    table: columnName,
    /** The column that names a row: it is searched, and it may not be secret or private. */
    label: columnName,
    /** The column whose value is what is chosen. */
    value: columnName.default("id"),
  }),
]);

/** What `pickedRows` says, written out for the type of a component. */
export type PickedRows =
  | { tool: "people" }
  | { tool: "type"; type: string; extension?: string | undefined }
  | { table: string; label: string; value: string };
