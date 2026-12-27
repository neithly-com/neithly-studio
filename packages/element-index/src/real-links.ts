import { ensureImport, syncImports } from "./edit-imports";
import { edited } from "./edit-module";
import { quoted } from "./edit-writer";
import { pointed } from "./match-columns";
import { Project, typedTableIn } from "./matched-project";
import { relativeTo, SCRIPT } from "./move-imports";
import { argumentsOf, findAll } from "./syntax";
import type { TableColumn } from "./types";
import { calleeOf } from "./workflow";

const PG_CORE = "drizzle-orm/pg-core";
/** The column that points at an identifier of each type, as the code of a project writes it. */
const POINTERS: Record<string, { pg: string; call: string }> = {
  uuid: { pg: "uuid", call: "uuid()" },
  smallint: { pg: "smallint", call: "smallint()" },
  integer: { pg: "integer", call: "integer()" },
  bigint: { pg: "bigint", call: 'bigint({ mode: "bigint" })' },
  text: { pg: "text", call: "text()" },
};

/**
 * A table of an extension kept after it goes, with the real foreign key in place of each
 * `people.link()`: the file it came from is gone. `types` says the type each name of the file is that
 * of (`people` is `users`). `path` is where it is kept. Undefined when a table it points at cannot be read.
 */
export function withRealLinks(
  path: string,
  text: string,
  types: Readonly<Record<string, string>>,
  files: Iterable<readonly [string, string]>,
): string | undefined {
  const project = new Project(files);
  let unread = false;
  const needed: { name: string; from: string }[] = [];
  const pg = new Set<string>();
  let ranges: { from: number; to: number }[] = [];
  const written = edited(path, text, (writer) => {
    const { source } = writer;
    const calls = findAll(source.top, (node) => node.name === "CallExpression");
    ranges = calls.flatMap((call) => {
      const [local = "", method, ...more] = source.path(calleeOf(call)) ?? [];
      const type = types[local];
      if (type === undefined || method !== "link" || more.length > 0) return [];
      const typed = project.types()?.find((each) => each.type === type);
      const table = typed && typedTableIn(project, typed);
      const id = table?.columns.find((column) => column.name === typed?.id);
      const written = id && (pointerOf(id) ?? undefined);
      if (!table || !id || !written) {
        unread = true;
        return [];
      }
      const said = source.string(source.properties(argumentsOf(call)[0]).get("onDelete"));
      const onDelete = said === "set null" ? said : "cascade";
      pg.add(written.pg);
      const folder = path.slice(0, path.lastIndexOf("/"));
      needed.push({
        name: table.declaredAs,
        from: relativeTo(folder, table.path.replace(SCRIPT, "")),
      });
      writer.change(
        call.from,
        call.to,
        `${written.call}.references(() => ${table.declaredAs}.${id.name}, { onDelete: ${quoted(onDelete)} })`,
      );
      return [{ from: call.from, to: call.to }];
    });
    syncImports(writer, ranges, [...pg], PG_CORE);
  });
  if (unread) return undefined;
  let [next] = written;
  for (const { name, from } of needed) {
    [next] = edited(path, next, (writer) => ensureImport(writer, name, from));
  }
  return next;
}

function pointerOf(id: TableColumn) {
  const { length } = id.size ?? {};
  if ((id.type === "varchar" || id.type === "char") && length !== undefined) {
    return { pg: id.type, call: `${id.type}({ length: ${length} })` };
  }
  return POINTERS[id.type === "varchar" ? "text" : pointed(id.type)];
}
