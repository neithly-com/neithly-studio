import { messageText } from "./messages";
import type { Plan, PlanOperation } from "./plan";
import { type DroppedRoute, keyOf, renamedRoute, sameRoute } from "./route-overrides";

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

type Installed = readonly { method: string; path: string }[];

/** The routes among these elements, as `METHOD /path`. */
const routesOf = (ids: Iterable<string>) =>
  [...ids].flatMap((id) => (id.startsWith(ROUTE) ? [id.slice(ROUTE.length)] : []));

/** Whether a route answered before, whatever its parameters are called now. */
const answered = (key: string, installed: Installed) =>
  installed.some((route) => sameRoute(keyOf(route), key));

/**
 * What the lock kept, by the name each element has now: an update may rename the parameters of a
 * route. One that answered already is another route, whatever its names.
 */
function followed(
  kept: readonly string[],
  elements: ReadonlyMap<string, PlanElement>,
  installed: Installed,
) {
  const gone = routesOf(kept.filter((id) => !elements.has(id)));
  const free = routesOf(elements.keys()).filter(
    (key) => !kept.includes(ROUTE + key) && !answered(key, installed),
  );
  return new Map(
    kept.map((id) => {
      if (elements.has(id) || !id.startsWith(ROUTE)) return [id, id];
      const to = renamedRoute(id.slice(ROUTE.length), gone, free);
      return [id, to === undefined ? id : ROUTE + to];
    }),
  );
}

/**
 * The elements that are off: those asked for, else those the lock kept. A locked or unknown one that
 * is asked for is a problem. A route the version makes required again, or gives another path, is in
 * `dropped`: a person accepts it first. The lock goes on keeping (`saved`) one that is only absent:
 * other settings or a later version may have it again.
 */
export function elementsOff(input: {
  plan: Plan;
  extension: { id: string; name: string; optional?: readonly string[] | undefined };
  asked: readonly string[] | undefined;
  /** What the lock says of the version installed. */
  previous: { off?: readonly string[] | undefined; routes: Installed } | undefined;
}) {
  const { plan, extension, asked, previous } = input;
  const elements = new Map(planElements(plan).map((element) => [element.id, element]));
  const optional = new Set(extension.optional ?? []);
  const installed = previous?.routes ?? [];
  const kept = followed(previous?.off ?? [], elements, installed);
  const off = new Set<string>();
  const problems: string[] = [];
  for (const id of asked ?? kept.values()) {
    const element = elements.get(id);
    if (element === undefined) {
      if (asked !== undefined)
        problems.push(messageText({ code: "notElement", id, extension: extension.id }));
    } else if (lockOf(plan, element, optional) !== undefined) {
      if (asked !== undefined)
        problems.push(messageText({ code: "elementLocked", id, name: extension.name }));
    } else off.add(id);
  }

  const now = new Set(kept.values());
  const added = routesOf(elements.keys()).filter(
    (key) => !now.has(ROUTE + key) && !off.has(ROUTE + key) && !answered(key, installed),
  );
  const dropped = [...kept].flatMap(([id, to]): DroppedRoute[] => {
    if (!id.startsWith(ROUTE)) return [];
    const route = id.slice(ROUTE.length);
    const element = elements.get(to);
    if (element !== undefined) {
      // Still theirs to choose: when it is on, they asked for it.
      if (lockOf(plan, element, optional) === undefined) return [];
      return [{ route, turnedOff: [to.slice(ROUTE.length)] }];
    }
    const alike = added.filter((key) => sameRoute(key, route));
    const turnedOff = alike.length > 0 ? alike : added;
    return turnedOff.length > 0 ? [{ route, turnedOff }] : [];
  });
  const goes = new Set(dropped.map(({ route }) => ROUTE + route));
  const absent = [...kept.keys()].filter(
    (id) => !elements.has(kept.get(id) ?? id) && !goes.has(id),
  );
  return { off, saved: [...off, ...absent].sort(), problems, dropped };
}
