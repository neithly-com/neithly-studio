/**
 * What a person may rename of a table a module brings (R17, 21 Dec feedback): its name in the
 * database, and the name of each of its columns, written in the `*.table.ts` file before the
 * module is added. The names in the code (the export, the keys of the columns) stay: the code of
 * the module keeps working, and an update merges the renamed file like any file the person changed.
 */

/** What may be changed of a table, as the person gives it: the new name, the new column names by key. */
export type TableRename = {
  name?: string | undefined;
  columns?: Record<string, string> | undefined;
};

/** A column as a table file declares it: its key in the code, and its name in the database. */
export type TableColumn = { key: string; name: string };

const SQL_NAME = /^[a-z][a-z0-9_]*$/;
const snake = (key: string) => key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);

/** The `key: type(` lines of the columns, in the order the file has them. */
const COLUMN = /^(\s{2,})(\w+):\s*(\w+)\(([^)]*)/gm;

/** The columns of the table of a file, with the name each has in the database. */
export function columnsOf(content: string): TableColumn[] {
  return [...content.matchAll(COLUMN)].map((match) => {
    const named = /^\s*["'`]([A-Za-z0-9_]+)["'`]/.exec(match[4]!);
    return { key: match[2]!, name: named?.[1] ?? snake(match[2]!) };
  });
}

/** The name of the table a file declares, if it declares one the way modules do. */
export function tableNameOf(content: string) {
  return /\.table\(\s*["'`]([a-z][a-z0-9_]*)["'`]/.exec(content)?.[1];
}

/**
 * The file with the table and the columns renamed, or why it cannot be: a name that is not
 * a lower-case SQL name, a column the table does not have, two columns of one name.
 */
export function renameTable(
  content: string,
  rename: TableRename,
): { content: string } | { problems: string[] } {
  const problems: string[] = [];
  let next = content;
  if (rename.name !== undefined && rename.name !== tableNameOf(content)) {
    if (!SQL_NAME.test(rename.name) || rename.name.length > 63) {
      problems.push(`${rename.name} is not a table name: lower-case letters, digits and _`);
    } else {
      next = next.replace(/(\.table\(\s*)(["'`])[a-z][a-z0-9_]*\2/, `$1"${rename.name}"`);
    }
  }
  const known = new Set(columnsOf(content).map((column) => column.key));
  for (const [key, name] of Object.entries(rename.columns ?? {})) {
    if (!known.has(key)) {
      problems.push(`The table has no column ${key}`);
      continue;
    }
    if (!SQL_NAME.test(name) || name.length > 63) {
      problems.push(`${name} is not a column name: lower-case letters, digits and _`);
      continue;
    }
    // The name goes first among the arguments, replacing one already there.
    const line = new RegExp(
      `^(\\s{2,}${key}:\\s*\\w+\\()(\\s*["'\`][A-Za-z0-9_]+["'\`]\\s*,?\\s*)?`,
      "m",
    );
    next = next.replace(line, (_, head: string, had: string | undefined) => {
      const rest = next.slice(next.search(line) + head.length + (had?.length ?? 0));
      const closes = /^\s*\)/.test(rest);
      return `${head}"${name}"${closes ? "" : ", "}`;
    });
  }
  const names = columnsOf(next).map((column) => column.name);
  const twice = names.find((name, index) => names.indexOf(name) !== index);
  if (twice !== undefined) problems.push(`Two columns are named ${twice}`);
  return problems.length > 0 ? { problems } : { content: next };
}
