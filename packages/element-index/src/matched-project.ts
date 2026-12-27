import { edited } from "./edit-module";
import { editTable, type TableEdit } from "./edit-table";
import { readFile } from "./read-file";
import { readTableTypes, TABLE_TYPES_PATH, tableImport, type TypedTable } from "./table-types";
import type { IndexedTable } from "./types";

/** Why a table cannot answer: a code and its values, which the caller words. */
export type MatchProblem = { [value: string]: string } & {
  code:
    | "typesUnread"
    | "typeTaken"
    | "tableGone"
    | "tableIdentifier"
    | "columnGone"
    | "columnKind"
    | "columnUnmatched"
    | "columnNotAdded"
    | "tableNotCreated";
};

export class Unmatched extends Error {
  readonly problem: MatchProblem;
  constructor(problem: MatchProblem) {
    super(problem.code);
    this.problem = problem;
  }
}

/** The files of a project as the matches so far leave them, and its tables read from them. */
export class Project {
  private readonly texts: Map<string, string>;
  readonly touched = new Set<string>();

  constructor(files: Iterable<readonly [string, string]>) {
    this.texts = new Map(files);
  }

  text(path: string) {
    return this.texts.get(path);
  }

  write(path: string, text: string) {
    if (this.texts.get(path) === text) return;
    this.texts.set(path, text);
    this.touched.add(path);
  }

  /** The tables it can match, those of `packages/db`: an extension keeps its own to itself. */
  tables(): (IndexedTable & { place: number; name: string; declaredAs: string })[] {
    return [...this.texts].flatMap(([path, text]) =>
      /^packages\/db\/src\/(?!kept\/).+\.table\.ts$/.test(path)
        ? readFile(path, text)
            .elements.filter((element): element is IndexedTable => element.kind === "table")
            .flatMap((table, place) =>
              table.name === undefined || table.declaredAs === undefined
                ? []
                : [{ ...table, place, name: table.name, declaredAs: table.declaredAs }],
            )
        : [],
    );
  }

  byName(name: string) {
    return this.tables().find((table) => table.name === name);
  }

  /** One known to be there: made or found a moment ago. */
  named(name: string) {
    const table = this.byName(name);
    if (!table) throw new Unmatched({ code: "tableGone", table: name });
    return table;
  }

  types() {
    const text = this.texts.get(TABLE_TYPES_PATH);
    return text === undefined ? [] : readTableTypes(text);
  }

  edit(path: string, edit: TableEdit) {
    const [text] = edited(path, this.texts.get(path) ?? "", (writer) => editTable(writer, edit));
    this.write(path, text);
  }
}

/** The table a type has in the project, by what `table-types.ts` imports. */
export const typedTableIn = (project: Project, typed: TypedTable) =>
  project
    .tables()
    .find((table) => table.declaredAs === typed.table && tableImport(table.path) === typed.from);
