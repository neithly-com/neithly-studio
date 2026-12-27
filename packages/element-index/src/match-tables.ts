import { createTable, SCHEMA_PATH, tablePathOf } from "./create-elements";
import type { Creation, WrittenFile } from "./create-workflow";
import {
  type AskedColumn,
  type Given,
  holds,
  makeUnique,
  newColumn,
  pointed,
  targetOf,
} from "./match-columns";
import { type MatchProblem, Project, typedTableIn, Unmatched } from "./matched-project";
import {
  NO_TABLE_TYPES,
  TABLE_TYPES_PATH,
  tableImport,
  type TypedTable,
  USERS_TYPE,
  withTypedTable,
} from "./table-types";
import type { IndexedTable } from "./types";

// The tables of a project matched to what an extension asks (ADR 0100): each column asked for is one
// the table has, or a new one written in it. What is written is worked out here, from the files
// given; the API writes it.

/** What answers it: a column of the table by its name, a new one, or nothing for an optional one. */
export type ColumnAnswer = { column: string } | { create: string } | null;

/** The table given a type, and what answers each extension that asks something of it. */
export interface TypeMatch {
  type: string;
  /** What the type is called, for the messages. */
  label: string;
  /** For one table of the project only. */
  unique: boolean;
  /** Its name in the database, or that of a table to create. */
  table: { name: string } | { create: string };
  /** The column of its identifier: its primary key when none is said. */
  id?: string | undefined;
  /** The columns of the display name of a person, in order; left out, those it has stay. */
  name?: readonly string[] | undefined;
  asked: readonly {
    extension: string;
    columns: readonly AskedColumn[];
    /** By the name of what is asked; one left out keeps the column it has. */
    answers: Readonly<Record<string, ColumnAnswer>>;
  }[];
}

/** A column of the display name of a person, in a table created for them. */
const nameColumn = (name: string) => ({ name, type: "string" as const, optional: true });

/** The table given the type, made when that is asked. */
function tableFor(project: Project, match: TypeMatch) {
  if ("create" in match.table) {
    const name = match.table.create;
    const schema = { path: SCHEMA_PATH, text: project.text(SCHEMA_PATH) ?? "" };
    const taken = project.byName(name) ?? project.text(tablePathOf(name));
    const made: Creation =
      taken === undefined
        ? createTable({ name, columns: (match.name ?? []).map(nameColumn) }, schema)
        : { refused: `The project has a table ${name}` };
    if ("refused" in made) {
      throw new Unmatched({ code: "tableNotCreated", table: name, reason: made.refused });
    }
    for (const { path, text } of made.files) project.write(path, text);
    return project.named(name);
  }
  const { name } = match.table;
  return project.named(name);
}

/** The identifier of the table: the column said, else its key; a foreign key needs one value a row. */
function identifierOf(table: IndexedTable & { name: string }, asked: string | undefined) {
  const column = table.columns.find((each) =>
    asked === undefined ? each.primaryKey : each.name === asked,
  );
  if (!column || !(column.primaryKey || (column.unique && !column.ignoreCase))) {
    throw new Unmatched({ code: "tableIdentifier", table: table.name });
  }
  return column;
}

/** The table of a match and its identifier, once it is known to take the type. */
function tableOf(project: Project, asked: TypeMatch) {
  const types = project.types();
  if (!types) throw new Unmatched({ code: "typesUnread", path: TABLE_TYPES_PATH });
  const table = tableFor(project, asked);
  const same = (typed: TypedTable) => typed.type === asked.type && typed.table === table.declaredAs;
  const before = types.find(same);
  const other = types.find((typed) => typed.type === asked.type && !same(typed));
  if (asked.unique && other) {
    const taken = typedTableIn(project, other)?.name ?? other.table;
    throw new Unmatched({ code: "typeTaken", type: asked.label, table: taken });
  }
  const id = identifierOf(table, asked.id ?? before?.id);
  for (const name of asked.name ?? []) {
    if (!table.columns.some((column) => column.name === name)) {
      throw new Unmatched({ code: "columnGone", column: name, table: table.name });
    }
  }
  return { asked, table, before, id };
}

/** A type for one table is given one alone, among the matches made together too. */
function assertOneTable(
  placed: readonly ReturnType<typeof tableOf>[],
  { asked, table }: ReturnType<typeof tableOf>,
) {
  const other = placed.find(
    (each) => each.asked.type === asked.type && each.table.name !== table.name,
  );
  if (asked.unique && other) {
    throw new Unmatched({ code: "typeTaken", type: asked.label, table: other.table.name });
  }
}

function match(
  project: Project,
  { asked, table, before, id }: ReturnType<typeof tableOf>,
  given: Given,
) {
  const columns: TypedTable["columns"] = {};
  const unanswered: Record<string, string[]> = {};
  for (const { extension, columns: needs, answers } of asked.asked) {
    const own: Record<string, string> = {};
    for (const need of needs) {
      const now = project.named(table.name);
      const kept = before?.columns[extension]?.[need.name];
      const answer = need.name in answers ? answers[need.name] : kept && { column: kept };
      if (!answer) {
        if (!need.optional) {
          throw new Unmatched({ code: "columnUnmatched", asked: need.label, table: table.name });
        }
        (unanswered[extension] ??= []).push(need.name);
        continue;
      }
      const type = need.to === USERS_TYPE ? USERS_TYPE : `${extension}:${need.to}`;
      const target =
        need.kind !== "link"
          ? undefined
          : need.to === "self"
            ? { table: now, id }
            : targetOf(project, type, given);
      if ("create" in answer) {
        newColumn(project, now, answer.create, need, target);
        own[need.name] = answer.create;
        continue;
      }
      const column = now.columns.find((each) => each.name === answer.column);
      if (!column) {
        throw new Unmatched({ code: "columnGone", column: answer.column, table: table.name });
      }
      if (!holds(column, need, target?.id)) {
        const kind = need.kind === "link" ? (target?.id.type ?? "link") : need.kind;
        throw new Unmatched({
          code: "columnKind",
          column: column.name,
          type: column.type,
          asked: need.label,
          kind: pointed(kind),
        });
      }
      makeUnique(project, now, column, need);
      own[need.name] = column.name;
    }
    columns[extension] = own;
  }
  const text = withTypedTable(project.text(TABLE_TYPES_PATH), {
    type: asked.type,
    table: table.declaredAs,
    from: tableImport(table.path),
    id: id.name,
    name: [...(asked.name ?? before?.name ?? [])],
    columns,
    unanswered,
  });
  if (text === undefined) throw new Unmatched({ code: "typesUnread", path: TABLE_TYPES_PATH });
  project.write(TABLE_TYPES_PATH, text);
}

/**
 * What matching tables writes, from the files of `packages/db/src` given by their path: the types, the
 * columns and the tables that are missing. All or nothing: every reason it cannot is given.
 */
export function matchTables(
  files: Iterable<readonly [string, string]>,
  matches: readonly TypeMatch[],
): { files: WrittenFile[]; problems: MatchProblem[] } {
  const before = new Map(files);
  const project = new Project(before);
  const problems: MatchProblem[] = [];
  const attempt = <T>(run: () => T) => {
    try {
      return run();
    } catch (error) {
      if (!(error instanceof Unmatched)) throw error;
      problems.push(error.problem);
      return undefined;
    }
  };
  // Every table first: the links of each may point at another, in both directions.
  const placed: ReturnType<typeof tableOf>[] = [];
  for (const each of matches) {
    const next = attempt(() => tableOf(project, each));
    if (next) attempt(() => assertOneTable(placed, next));
    if (next) placed.push(next);
  }
  if (problems.length > 0) return { files: [], problems };
  const given: Given = new Map(
    placed.map(({ asked, table, id }) => [asked.type, { table: table.name, id: id.name }]),
  );
  for (const each of placed) attempt(() => match(project, each, given));
  if (problems.length > 0) return { files: [], problems };
  // The runtime of the extensions reads it, even with no table in it.
  if (project.text(TABLE_TYPES_PATH) === undefined) project.write(TABLE_TYPES_PATH, NO_TABLE_TYPES);
  return {
    files: [...project.touched].map((path) => ({
      path,
      text: project.text(path) ?? "",
      added: !before.has(path),
    })),
    problems,
  };
}

/** A table that has a type, by its name in the database. */
export type TypedTableIn = TypedTable & { tableName: string; id: string };

/** The tables that have a type, from the files given; undefined when the types cannot be read. */
export function typedTablesIn(
  files: Iterable<readonly [string, string]>,
): TypedTableIn[] | undefined {
  const project = new Project(files);
  return project.types()?.flatMap((typed) => {
    const table = typedTableIn(project, typed);
    return table && typed.id !== undefined
      ? [{ ...typed, id: typed.id, tableName: table.name }]
      : [];
  });
}
