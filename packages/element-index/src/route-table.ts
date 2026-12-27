import { refuse } from "./edit-writer";
import { say } from "./say";

/**
 * What a route that works on a table needs to know of its columns to be safe by default: which
 * are its key, and which are secret (`privateColumn(…)`, a password hash). The editor of the
 * console and the tool of the AI both give them from the index of the project.
 */
export interface RouteColumn {
  name: string;
  /** `.primaryKey()`: the database makes it, a request does not choose it. */
  primaryKey?: boolean | undefined;
  /** A secret column: never read by a route, never written by one. */
  secret?: boolean | undefined;
}

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;
const quoted = (text: string) => JSON.stringify(text);

/** The columns a route may give back: all but the secret ones. */
export const readableOf = (columns: readonly RouteColumn[]) =>
  columns.filter((column) => !column.secret);

/** The columns a request may write: not the key, not a secret one. */
export const writableOf = (columns: readonly RouteColumn[]) =>
  columns.filter((column) => !column.secret && !column.primaryKey);

/** The table has a secret column. */
export const holdsSecrets = (columns: readonly RouteColumn[]) =>
  columns.some((column) => column.secret);

/** The column named `id`, or the one that is the key, that a route finds a row by. */
export const keyOf = (columns: readonly RouteColumn[]) =>
  columns.find((column) => column.primaryKey)?.name ?? "id";

/** The columns are names of the code: they are written in it. */
export function checkColumns(columns: readonly RouteColumn[]) {
  for (const { name } of columns) {
    if (!IDENTIFIER.test(name)) refuse(say("controller.notIdentifier", { name }));
  }
}

/**
 * The argument of `select(…)` or `returning(…)`: nothing while no column is secret (all come
 * back), else the columns that may.
 */
export function projectionOf(table: string, columns: readonly RouteColumn[]) {
  if (!holdsSecrets(columns)) return "";
  const shown = readableOf(columns);
  // `select({})` is refused by the database layer when the code runs.
  if (shown.length === 0) refuse(say("controller.noReadable"));
  return `{ ${shown.map((column) => `${column.name}: ${table}.${column.name}`).join(", ")} }`;
}

/** A list is not put in the order of a secret column: the order would tell its values. */
export function checkOrder(columns: readonly RouteColumn[], orderBy: string | undefined) {
  if (orderBy === undefined) return;
  const column = columns.find((each) => each.name === orderBy);
  if (!column) refuse(say("controller.noColumn", { name: orderBy }));
  if (column.secret) refuse(say("controller.orderSecret", { name: orderBy }));
}

/** The type of what a request may send: `Pick<typeof t.$inferInsert, "a" | "b">`. */
export const bodyTypeOf = (table: string, columns: readonly RouteColumn[], partial: boolean) => {
  const fields = writableOf(columns).map((column) => quoted(column.name));
  if (fields.length === 0) refuse(say("controller.noFields"));
  const picked = `Pick<typeof ${table}.$inferInsert, ${fields.join(" | ")}>`;
  return partial ? `Partial<${picked}>` : picked;
};

/** The statements that refuse a body that holds a field the route does not accept. */
export const checkBodyOf = (columns: readonly RouteColumn[]) =>
  `const accepted: string[] = [${writableOf(columns)
    .map((column) => quoted(column.name))
    .join(
      ", ",
    )}];\nconst unknown = Object.keys(body).filter((key) => !accepted.includes(key));\nif (unknown.length > 0) throw new BadRequestException(\`Unknown field: \${unknown.join(", ")}\`);`;
