import { followLinks } from "./element-links";
import {
  type ElementKind,
  type ElementLock,
  lockOf,
  type PlanElement,
  planElements,
} from "./elements";
import type { Plan } from "./plan";

/**
 * What the console shows of one element of an extension (ADR 0097, "Turning off an element"): its
 * name, whether the developer may turn it off, and whether it is off, by their choice or because the
 * elements it served are off.
 */
export type ElementView = {
  id: string;
  kind: ElementKind;
  /** As the console says it: `POST /auth/login`, the name of a table, the label of a workflow. */
  name: string;
  /** Why it cannot be turned off; null when it can. */
  lock: ElementLock | null;
  off: boolean;
  /** The elements that are off and that it served, when it is off with them and not by choice. */
  followedBy: string[];
};

const nameOf = (plan: Plan, element: PlanElement) => {
  for (const operation of plan.operations) {
    switch (operation.op) {
      case "table":
        if (element.id === `table:${operation.name}`) return operation.name;
        break;
      case "route":
        if (element.id === `route:${operation.method} ${operation.path}`) {
          return `${operation.method} ${operation.path}`;
        }
        break;
      case "workflow":
      case "event":
        if (element.id === `${operation.op}:${operation.file}`) return operation.label;
        break;
      case "env":
        if (element.id === `env:${operation.name}`) return operation.name;
        break;
      default:
    }
  }
  return element.file ?? element.id;
};

/**
 * The elements of the whole plan, each with its lock and whether it is off. `off` is the choice of
 * the developer, already checked; the links are read from the code, as the install reads them.
 */
export function elementViews(input: {
  plan: Plan;
  optional: readonly string[];
  off: readonly string[];
  read: (path: string) => string | undefined;
}): ElementView[] {
  const chosen = new Set(input.off);
  const followed = followLinks(input.plan, input.read, chosen);
  const optional = new Set(input.optional);
  return planElements(input.plan).map((element) => ({
    id: element.id,
    kind: element.kind,
    name: nameOf(input.plan, element),
    lock: lockOf(input.plan, element, optional) ?? null,
    off: chosen.has(element.id) || followed.has(element.id),
    followedBy: chosen.has(element.id) ? [] : (followed.get(element.id) ?? []),
  }));
}
