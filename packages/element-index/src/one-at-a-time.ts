import { tableOf } from "./resolve";
import { said } from "./say";
import type {
  IndexedWorkflow,
  Location,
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
    const protect = protection(workflow, write.at, table, elements);
    return [
      {
        severity: "warning",
        code: "read-then-write",
        ...(unique === undefined
          ? said(`problem.readThenWrite.${write.operation}`, values)
          : said("problem.readThenWriteUnique.insert", { ...values, column: unique })),
        path: workflow.path,
        at: write.at,
        ...(protect ? { protect } : {}),
      },
    ];
  });
}

/**
 * The fix the warning offers: the parts of `run` from its first to the one that holds the write,
 * in a block that waits on the field of the input that is a column of the table written (`item_id`
 * for `reservations`): what the requests that must not meet have in common. None when the input
 * has no such field, or the write is not in a part of `run`.
 */
function protection(
  workflow: IndexedWorkflow,
  write: Location,
  table: Known | undefined,
  elements: readonly Known[],
) {
  const columns = new Set(
    (table?.columns ?? []).filter((column) => column.primaryKey !== true).map(({ name }) => name),
  );
  const field = turnFields(inputOf(workflow, elements)).find((path) => columns.has(path));
  const first = workflow.outline[0];
  // The write is in the method of a step, or in the part itself.
  const holds = (node: OutlineNode) => {
    let found = false;
    walkOutline([node], (inner) => {
      const where = inner.kind === "step" && inner.method ? inner.method : inner.at;
      if (where.from <= write.from && write.to <= where.to) found = true;
    });
    return found;
  };
  const last = workflow.outline.find(holds);
  // Already in a block that does not wait: a block holds no other, so no wrap is offered.
  if (!field || !first || !last || last.kind === "transaction") return undefined;
  const scope = `${field.replace(/_id$/, "").replaceAll(/[^A-Za-z0-9]/g, "") || "values"}s`;
  return { at: first.at.from, last: last.at.from, scope, value: `input.${field}` };
}
