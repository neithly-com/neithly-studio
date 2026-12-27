import {
  fieldKindOf,
  type IndexedElement,
  type IndexedEvent,
  type IndexedWorkflow,
  namesAt,
  type OutlineNode,
  rowNames,
  type ScopeName,
  tableOf,
  toolNames,
} from "@repo/element-index";

import type { IndexWithDrafts } from "#src/components/index-with-drafts";
import {
  completerIn,
  diagnoserIn,
  type useExpressionDocument,
  valueStart,
} from "#src/components/organigram/expression-completion";
import { missingRequired } from "#src/components/organigram/missing-columns";
import type { ValuesContext } from "#src/components/organigram/part-values";
import { columnValueType } from "#src/components/organigram/value-types";
import { wordsOf } from "#src/lib/data/type-words";
import { positionIn } from "#src/lib/editor/code-locations";

/** What the pane gives the values of a part to be read in: its file, its branch and its words. */
interface ValuesContextOf {
  path: string;
  /** The file as the outline read it. */
  valued: { text: string; nodes: OutlineNode[] };
  /** Every element of the branch, its drafts read. */
  elements: IndexWithDrafts["elements"];
  events: NonNullable<ValuesContext["events"]>;
  workflows: NonNullable<ValuesContext["workflows"]>;
  tables: NonNullable<ValuesContext["tables"]>;
  applications: NonNullable<ValuesContext["applications"]>;
  workflow: IndexedElement | undefined;
  /** The event that starts the workflow, as the index of the branch knows it. */
  started: Pick<IndexedEvent, "fields" | "schema"> | undefined;
  expressions: ReturnType<typeof useExpressionDocument>;
  /** The words it says, from the pane: its texts are keys of its own namespaces. */
  words: {
    listOf: (type: string) => string;
    elementOf: (kind: IndexedElement["kind"]) => string;
  };
  /** Shows a line of the code, when a value asks to be opened there. */
  showCode: (line: number, character: number) => void;
}

/**
 * What the drawers of the parts read of the file and the branch: the names in scope, the fields of
 * the events and the schemas, the columns of the tables, and the expression services (TypeScript).
 */
export function valuesContextOf({
  path,
  valued,
  elements,
  events,
  workflows,
  tables,
  applications,
  workflow,
  started,
  expressions,
  words,
  showCode,
}: ValuesContextOf): ValuesContext {
  // By its name, as the index resolved it from its import: two events of the application
  // exported under the same local name are told apart.
  const eventOf = (event?: string) => events.find((known) => known.name === event);
  const fieldsOf = (event?: string) => eventOf(event)?.fields ?? [];
  // What a launched workflow takes: the schema of the event that starts it, else its own.
  const launchedSchema = (slug?: string) => {
    const launched = elements.find(
      (element): element is IndexedWorkflow => element.kind === "workflow" && element.slug === slug,
    );
    if (launched?.trigger.type === "event") return eventOf(launched.trigger.event)?.schema;
    return launched?.input;
  };
  const launchedFields = (slug?: string) =>
    (launchedSchema(slug)?.fields ?? []).filter((field) => field.parent === undefined);
  // Those of the event that starts it, else of the schema of its own a route's workflow has.
  const own = workflow?.kind === "workflow" ? workflow.input : undefined;
  const input = ((started ? started.schema : own)?.fields ?? []).filter(
    (field) => field.parent === undefined,
  );
  const fieldTypes = Object.fromEntries(
    input.flatMap((field) => {
      const kind = fieldKindOf(field);
      return kind ? [[field.name, field.array ? words.listOf(wordsOf(kind)) : wordsOf(kind)]] : [];
    }),
  );
  const fieldValueTypes = Object.fromEntries(
    input.map((field) => [
      field.name,
      {
        type: field.type,
        array: field.array,
        values: field.values,
        format: field.format,
        optional: field.optional,
      },
    ]),
  );
  // The signed-in user of the route, as the guard of the project gives it (ADR 0069).
  const text = wordsOf("text");
  const userFields = { id: text, name: text, role: "Role" };
  const tools = toolNames(valued.text);
  // An event, a table or a function the file imports has no type written: the selector said
  // nothing of it (TB-10, #462). It says what it is.
  const kinds = new Map(
    elements.flatMap((element) =>
      element.declaredAs === undefined ? [] : [[element.declaredAs, element.kind] as const],
    ),
  );
  const typed = (name: ScopeName): ScopeName => {
    const kind = name.origin === "module" && !name.type ? kinds.get(name.name) : undefined;
    return kind ? { ...name, type: words.elementOf(kind) } : name;
  };
  // A row read has the columns of its table, without TypeScript to say so.
  const rows = rowNames(valued.nodes, valued.text);
  const withColumns = (name: ScopeName) => {
    // A parameter given that row: its type names the step it comes from.
    const method = /^Awaited<ReturnType<\w+\["(\w+)"\]>>$/.exec(name.type ?? "")?.[1];
    // By name among what a step or a loop declares: a variable of a step's method may bear it too.
    const declared = name.origin === "step" || name.origin === "loop";
    const row = method ? rows.steps.get(method) : declared ? rows.names.get(name.name) : undefined;
    if (!row || row.many || name.origin === "module") return typed(name);
    const table = tableOf(path, row.database.table, elements);
    if (table?.kind !== "table") return typed(name);
    return {
      ...name,
      row: {
        table: row.database.tableName ?? table.name,
        fields: table.columns.map((column) => column.name),
      },
      fieldTypes: Object.fromEntries(table.columns.map((column) => [column.name, column.type])),
      // What each column holds as Drizzle gives it: a column read by a step is as certain as a
      // field of the input, so one that cannot be given to the field asked is refused (H2).
      fieldValueTypes: Object.fromEntries(
        table.columns.flatMap((column) => {
          const held = columnValueType(column);
          return held ? [[column.name, held]] : [];
        }),
      ),
    };
  };
  return {
    namesAt: (offset, call) =>
      namesAt(valued.text, offset, call)
        .filter((name) => name.origin !== "module" || !tools.has(name.name))
        .map((name) =>
          name.origin === "user"
            ? { ...name, fieldTypes: userFields }
            : // The input as the run takes it, or as a step it was given to takes it (`input: Input`):
              // the same schema, whichever name says it (H2). Only that parameter bears the type `Input`:
              // « New workflow » declares it, and no step or row is typed so.
              name.whole || name.type === "Input"
              ? { ...name, fieldTypes, fieldValueTypes }
              : withColumns(name),
        ),
    inputFields: started ? started.fields : input.map((field) => field.name),
    eventFields: (node) =>
      node.kind === "launch"
        ? launchedFields(node.workflow).map((field) => field.name)
        : node.kind === "emit" || node.kind === "wait"
          ? fieldsOf(node.event)
          : [],
    // A field of its own, not one of an object in it: the drawer gives only those.
    eventField: (node, name) =>
      node.kind === "launch"
        ? launchedFields(node.workflow).find((field) => field.name === name)
        : node.kind === "emit" || node.kind === "wait"
          ? eventOf(node.event)?.schema?.fields.find(
              (field) => field.parent === undefined && field.name === name,
            )
          : undefined,
    workflows,
    events,
    applications,
    // By the import of the file, as the index names the table: none when it does not know it.
    tables,
    tableColumns: (node) => {
      const table =
        node.kind === "step" && node.database
          ? tableOf(path, node.database.table, elements)
          : undefined;
      return table?.kind === "table" ? table.columns.map((column) => column.name) : [];
    },
    tableTypes: (node) => {
      const table =
        node.kind === "step" && node.database
          ? tableOf(path, node.database.table, elements)
          : undefined;
      return table?.kind === "table"
        ? Object.fromEntries(table.columns.map((column) => [column.name, column.type]))
        : {};
    },
    tableFacts: (node) => {
      const table =
        node.kind === "step" && node.database
          ? tableOf(path, node.database.table, elements)
          : undefined;
      return table?.kind === "table"
        ? Object.fromEntries(
            table.columns.map((column) => [
              column.name,
              {
                required: column.required,
                filled: column.filled,
                // No two rows share it: what an insert that updates can find the row by.
                key:
                  column.unique === true ||
                  column.primaryKey === true ||
                  (table.indexes ?? []).some(
                    ({ kind, columns }) =>
                      kind === "unique" && columns.length === 1 && columns[0] === column.name,
                  ),
              },
            ]),
          )
        : {};
    },
    missingColumns: (node) => {
      if (node.kind !== "step" || !node.database) return [];
      const table = tableOf(path, node.database.table, elements);
      if (table?.kind !== "table") return [];
      const facts = Object.fromEntries(
        table.columns.map((column) => [column.name, { required: column.required }]),
      );
      return missingRequired(
        node.database,
        table.columns.map((column) => column.name),
        facts,
      );
    },
    // What a value of one of them is: a yes or no, one of its values, a moment (P15).
    columnType: (node, name) => {
      const table =
        node.kind === "step" && node.database
          ? tableOf(path, node.database.table, elements)
          : undefined;
      const column =
        table?.kind === "table" ? table.columns.find((each) => each.name === name) : undefined;
      return column && columnValueType(column);
    },
    completeAt: expressions ? completerIn(expressions, path, valued.text) : undefined,
    diagnoseAt: diagnoserIn(expressions, path, valued.text),
    // Found when it is asked for: the writer runs on the file once per click, not per render.
    showAt:
      (...places) =>
      () => {
        const { line, character } = positionIn(valued.text, valueStart(path, valued.text, places));
        showCode(line + 1, character);
      },
  };
}
