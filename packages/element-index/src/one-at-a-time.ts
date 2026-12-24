import { tableOf } from "./resolve";
import { said, type SayValues } from "./say";
import type {
  DecidedWrite,
  IndexedWorkflow,
  OutlineNode,
  Problem,
  SchemaField,
  SchemaShape,
} from "./types";
import { walkOutline } from "./workflow";

// What the project says of `oneAtATime`, a workflow whose runs go one at a time (ADR 0031): the
// fields it can go by, the one that is none, and the workflows that would need it (K19).

/** What these checks need of an element: the index of a branch, or what the API gives of it. */
interface Known {
  kind: string;
  path: string;
  declaredAs?: string;
  name?: string;
  columns?: readonly { name: string; unique?: true; primaryKey?: true }[];
  schema?: SchemaShape;
}

/** A field of an input by its path in it: `equipmentId`, `order.id`. */
const pathOf = (field: SchemaField) =>
  field.parent === undefined ? field.name : `${field.parent}.${field.name}`;

/**
 * The fields of an input a workflow can go one at a time by, as `oneAtATime` names them: one value
 * a run, so neither an object nor anything of a list.
 */
export function turnFields(input: SchemaShape | undefined): string[] {
  return (input?.fields ?? [])
    .filter((field) => field.type !== "object" && !field.array)
    .map(pathOf)
    .filter((path) => !path.includes("[]"));
}

/** The input of a workflow, read field by field: its own, or that of the event that starts it. */
export function inputOf(
  workflow: IndexedWorkflow,
  elements: readonly Known[],
): SchemaShape | undefined {
  const { trigger } = workflow;
  if (workflow.input || workflow.inputOf !== "event" || trigger.type !== "event") {
    return workflow.input;
  }
  return elements.find((element) => element.kind === "event" && element.name === trigger.event)
    ?.schema;
}

/**
 * What is to say of the runs of a workflow that go together, or one at a time: the workflow is one
 * resolved in its project. A warning: that two runs at once are no harm, only the owner knows.
 */
export function turnProblems(workflow: IndexedWorkflow, elements: readonly Known[]): Problem[] {
  const name = workflow.slug ?? workflow.path.slice(workflow.path.lastIndexOf("/") + 1);
  const { oneAtATime } = workflow;
  if (typeof oneAtATime === "string") {
    const input = inputOf(workflow, elements);
    // An input the reader does not read, or not whole, may have it.
    const known =
      !input ||
      input.fields.some(
        (field) =>
          oneAtATime === pathOf(field) ||
          (field.type === "code" && oneAtATime.startsWith(`${pathOf(field)}.`)),
      );
    return known
      ? []
      : [
          {
            severity: "warning",
            code: "one-at-a-time-unknown-field",
            ...said("problem.turnField", { name, field: oneAtATime }),
            path: workflow.path,
            at: workflow.at,
          },
        ];
  }
  // Only of the requests: anyone can send two at once. Two events of one order at the same moment
  // are rare, and a warning on each workflow that marks an order would be read no more.
  if (
    workflow.trigger.type !== "http" ||
    oneAtATime === true ||
    workflow.asCode?.oneAtATime !== undefined
  ) {
    return [];
  }
  // A workflow that waits for its turn on a value has done what the warning asks (ADR 0078).
  let locks = false;
  walkOutline(workflow.outline, (node) => {
    if (node.kind === "lock") locks = true;
  });
  if (locks) return [];
  const seen = new Set<string>();
  return (workflow.decidedWrites ?? []).flatMap((write): Problem[] => {
    const table = tableOf(workflow.path, write.table, elements);
    const refused = write.absentBy?.some((column) =>
      table?.columns?.some(
        (each) => each.name === column && (each.unique === true || each.primaryKey === true),
      ),
    );
    const tableName = table?.name ?? write.table.local;
    if (refused || seen.has(tableName)) return [];
    seen.add(tableName);
    const unique = write.absentBy?.length === 1 ? write.absentBy[0] : undefined;
    const values = { name, table: tableName };
    const protect = protection(workflow, write, table, elements);
    return [
      {
        severity: "warning",
        code: "read-then-write",
        ...(unique === undefined
          ? saidOfTurns(write.operation, values, protect !== undefined)
          : said("problem.readThenWriteUnique.insert", { ...values, column: unique })),
        path: workflow.path,
        at: write.at,
        ...(protect ? { protect } : {}),
      },
    ];
  });
}

/**
 * Two requests that both pass. Beside its button, the console says that alone; with none, and for
 * whoever reads the English with no button (the MCP), it says what to do too.
 */
function saidOfTurns(operation: DecidedWrite["operation"], values: SayValues, fixed: boolean) {
  const advice = said(`problem.readThenWriteAdvice.${operation}`, values);
  return fixed
    ? { ...said(`problem.readThenWrite.${operation}`, values), message: advice.message }
    : advice;
}

/**
 * The fix the warning offers: the parts of `run` from its first to the one that holds the write,
 * in a block that waits on the field of the input that says which row is at stake: a column of the
 * table written (`item_id` for `reservations`), or else the row changed itself (`item_id` or `id`
 * for `items`). None when the input has no such field, or more than one that could be it, or the
 * write is not in a part of `run`.
 */
function protection(
  workflow: IndexedWorkflow,
  write: DecidedWrite,
  table: Known | undefined,
  elements: readonly Known[],
) {
  const columns = new Set(
    (table?.columns ?? []).filter((column) => column.primaryKey !== true).map(({ name }) => name),
  );
  const fields = turnFields(inputOf(workflow, elements));
  // `items` → `item_id`, `itemId`; a row inserted has no id to wait on.
  const one = (table?.name ?? write.table.local.replace(/Table$/, "")).replace(/s$/, "");
  const ofRow = write.operation === "insert" ? [] : [`${one}_id`, `${one}Id`, "id"];
  // Two texts of the input that are both columns of the table (`eleve` and `cours` for the
  // enrolments of a course): which one two requests have in common is not for the tool to guess.
  // A lock on the wrong one lets both through while the button says it protects, so no button is
  // offered and the warning says what to do. A number or a date is no key of a row: it is left
  // out of the count (`quantity` of a booking).
  const texts = new Set(
    (inputOf(workflow, elements)?.fields ?? [])
      .filter((one) => one.type === "text")
      .map((one) => pathOf(one)),
  );
  const byColumn = fields.filter((path) => columns.has(path));
  const keys = byColumn.filter((path) => texts.has(path));
  const field =
    ofRow.find((name) => fields.includes(name)) ??
    (keys.length === 1
      ? keys[0]
      : keys.length === 0 && byColumn.length === 1
        ? byColumn[0]
        : undefined);
  const first = workflow.outline[0];
  // The write is in the method of a step, or in the part itself.
  const holds = (node: OutlineNode) => {
    let found = false;
    walkOutline([node], (inner) => {
      const where = inner.kind === "step" && inner.method ? inner.method : inner.at;
      if (where.from <= write.at.from && write.at.to <= where.to) found = true;
    });
    return found;
  };
  const last = workflow.outline.find(holds);
  // Already in a block that does not wait: a block holds no other, so no wrap is offered.
  if (!field || !first || !last || last.kind === "transaction") return undefined;
  const stem = field === "id" ? one : field.replace(/_id$|Id$/, "").replaceAll(/[^A-Za-z0-9]/g, "");
  return {
    at: first.at.from,
    last: last.at.from,
    scope: `${stem || "value"}s`,
    value: `input.${field}`,
  };
}
