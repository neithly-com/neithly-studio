import { messageText } from "./messages";
import type { Plan, PlanOperation } from "./plan";
import { renamedRoute } from "./route-overrides";

/**
 * The elements of an extension the developer may turn off one by one (ADR 0097, "Turning off an
 * element"): a workflow, an event, a table, a route, a variable, or a file the others do not name.
 * The lock keeps the ones turned OFF, by the id below, so that an element a later version adds
 * arrives turned on and one it drops is simply ignored.
 *
 * It is not a plan setting: the plans are written for each combination of the settings (at most
 * 32), which a choice per element would blow up.
 */
export type ElementKind = "workflow" | "event" | "table" | "route" | "env" | "file";

export type PlanElement = {
  /** `table:<name>`, `route:<METHOD> <path>`, `workflow:<file>`, `event:<file>`, `env:<NAME>`, `file:<path>`. */
  id: string;
  kind: ElementKind;
  /** The file of the package that goes with it, when it has one: not copied when it is off. */
  file?: string;
};

/** The element an operation is, when the developer may turn it off. */
function elementOf(operation: PlanOperation): PlanElement | undefined {
  switch (operation.op) {
    case "table":
      return {
        id: `table:${operation.name}`,
        kind: "table",
        file: operation.file,
      };
    case "route":
      return {
        id: `route:${operation.method} ${operation.path}`,
        kind: "route",
        file: operation.file,
      };
    case "workflow":
      return {
        id: `workflow:${operation.file}`,
        kind: "workflow",
        file: operation.file,
      };
    case "event":
      return {
        id: `event:${operation.file}`,
        kind: "event",
        file: operation.file,
      };
    case "env":
      return { id: `env:${operation.name}`, kind: "env" };
    default:
      return undefined;
  }
}

/** The elements of a plan, in the order of its operations; its files no other element names last. */
export function planElements(plan: Plan): PlanElement[] {
  const elements = plan.operations.flatMap((operation) => elementOf(operation) ?? []);
  // A file another operation points at (a hook, a node, a provider, a check) is not free to go.
  const named = new Set(
    plan.operations.flatMap((operation) =>
      operation.op === "files" || !("file" in operation) ? [] : [operation.file],
    ),
  );
  for (const operation of plan.operations) {
    if (operation.op !== "files") continue;
    for (const path of operation.paths) {
      if (!named.has(path)) elements.push({ id: `file:${path}`, kind: "file", file: path });
    }
  }
  return elements;
}

/** The slug a workflow file gives its workflow: `workflows/new-person.workflow.ts` is `new-person`. */
export const workflowSlug = (file: string) =>
  (file.split("/").pop() ?? file).replace(/\.workflow\.ts$/, "");

/**
 * Why an element cannot be turned off, or undefined when it can. Everything is locked until the
 * author says `optional` in the manifest: the tool cannot tell what the code of the extension
 * needs. A workflow an operation `call` runs is locked by the tool, which knows it.
 */
export type ElementLock = "required" | "called" | "event";
export function lockOf(
  plan: Plan,
  element: PlanElement,
  optional: ReadonlySet<string>,
): ElementLock | undefined {
  if (element.kind === "workflow") {
    const called = plan.operations.some(
      (operation) =>
        operation.op === "call" && operation.workflow === workflowSlug(element.file ?? ""),
    );
    if (called) return "called";
  }
  // An event is turned off the day `emit` of one that is off does nothing: until then its file is
  // kept but the engine would refuse what the extension sends.
  if (element.kind === "event") return "event";
  return optional.has(element.id) ? undefined : "required";
}

/** The plan without the elements turned off: their operations, and their files nobody else names. */
export function withoutElements(plan: Plan, off: ReadonlySet<string>): Plan {
  if (off.size === 0) return plan;
  const goneIds = new Set(
    planElements(plan)
      .filter((element) => off.has(element.id))
      .map(({ id }) => id),
  );
  // A file leaves with its elements only when all of them go: another element that stays, a hook, a
  // node, a provider or a check may name the same file, and the plan must still copy it.
  const stays = new Set<string>();
  const leaves = new Set<string>();
  for (const operation of plan.operations) {
    if (operation.op === "files" || !("file" in operation)) continue;
    const element = elementOf(operation);
    (element !== undefined && goneIds.has(element.id) ? leaves : stays).add(operation.file);
  }
  for (const element of planElements(plan)) {
    if (element.kind === "file" && element.file !== undefined && goneIds.has(element.id)) {
      leaves.add(element.file);
    }
  }
  const goneFiles = new Set([...leaves].filter((file) => !stays.has(file)));
  return {
    ...plan,
    operations: plan.operations.flatMap((operation): PlanOperation[] => {
      const element = elementOf(operation);
      if (element !== undefined && goneIds.has(element.id)) return [];
      if (operation.op !== "files") return [operation];
      const paths = operation.paths.filter((path) => !goneFiles.has(path));
      return paths.length === 0 ? [] : [{ ...operation, paths }];
    }),
  };
}

const ROUTE = "route:";

/** What the lock kept, each element under the name it has now: an update may rename the parameters of a route. */
function followed(kept: readonly string[], elements: ReadonlyMap<string, PlanElement>) {
  const routes = (ids: Iterable<string>) =>
    [...ids].flatMap((id) => (id.startsWith(ROUTE) ? [id.slice(ROUTE.length)] : []));
  const gone = routes(kept.filter((id) => !elements.has(id)));
  const free = routes(elements.keys()).filter((key) => !kept.includes(ROUTE + key));
  return kept.map((id) => {
    if (elements.has(id) || !id.startsWith(ROUTE)) return id;
    const to = renamedRoute(id.slice(ROUTE.length), gone, free);
    return to === undefined ? id : ROUTE + to;
  });
}

/**
 * The elements that are off: those asked for, else those the lock kept. One an update no longer
 * finds is dropped, and a locked or unknown one that is asked for is a problem. A version that makes
 * a kept one required again turns it back on, without a word.
 */
export function elementsOff(input: {
  plan: Plan;
  extension: { id: string; name: string; optional?: readonly string[] | undefined };
  asked: readonly string[] | undefined;
  kept: readonly string[] | undefined;
}) {
  const { plan, extension, asked, kept } = input;
  const elements = new Map(planElements(plan).map((element) => [element.id, element]));
  const optional = new Set(extension.optional ?? []);
  const off = new Set<string>();
  const problems: string[] = [];
  for (const id of asked ?? followed(kept ?? [], elements)) {
    const element = elements.get(id);
    if (element === undefined) {
      if (asked !== undefined)
        problems.push(messageText({ code: "notElement", id, extension: extension.id }));
    } else if (lockOf(plan, element, optional) !== undefined) {
      if (asked !== undefined)
        problems.push(messageText({ code: "elementLocked", id, name: extension.name }));
    } else off.add(id);
  }
  return { off, problems };
}
