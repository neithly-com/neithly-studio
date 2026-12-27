import { CALL_POINT, EVENTS_POINT, eventName } from "./event-files";
import { engineVersion, type Extension, toolEngine } from "./extension";
import { hookPoint } from "./index";
import type { Plan, PlanOperation } from "./plan";
import { BROUGHT_SERVICES_SINCE, serviceName } from "./service-files";
import { ANSWERS_POINT } from "./services";
import { TABLE_TYPES_SINCE } from "./table-needs";
import { workflowName, WORKFLOWS_POINT } from "./workflow-files";

type Announced = {
  /** The list of `permissions` that names it. */
  list?:
    | "tables"
    | "routes"
    | "env"
    | "hooks"
    | "events"
    | "workflows"
    | "services"
    | "asks"
    | "answers";
  name: string;
  /** The point of the project it plugs into, which an older tool may not have. */
  point?: string;
  /** The first version of the tool that knows it, for what plugs into no point. */
  since?: string;
};

/** How a manifest announces an operation of a plan: what `build` writes and `check` asks for. */
export function announcedBy(operation: PlanOperation): Announced {
  switch (operation.op) {
    case "table":
      return { list: "tables", name: operation.name };
    case "route":
      return { list: "routes", name: `${operation.method} ${operation.path}` };
    case "env":
      return { list: "env", name: operation.name };
    case "hook":
      return { list: "hooks", name: operation.at, point: operation.at };
    case "event":
      return { list: "events", name: eventName(operation.file), point: EVENTS_POINT };
    case "workflow":
      return { list: "workflows", name: workflowName(operation.file), point: WORKFLOWS_POINT };
    case "call":
      return { list: "workflows", name: operation.workflow, point: CALL_POINT };
    case "service":
      return {
        list: "services",
        name: serviceName(operation.file),
        since: BROUGHT_SERVICES_SINCE,
      };
    case "ask":
      return { list: "asks", name: operation.service, point: ANSWERS_POINT };
    case "answer":
      return { list: "answers", name: operation.service, point: ANSWERS_POINT };
    case "type":
    case "people":
      return { name: "", since: TABLE_TYPES_SINCE };
    default:
      return { name: "" };
  }
}

/** The first version of the tool that knows what an operation says, if it asks for one. */
export const sinceOf = ({ since, point }: Announced) =>
  since ?? (point === undefined ? undefined : hookPoint(point)?.since);

/**
 * What a plan does that its manifest did not announce (E7), one line each. The permissions are
 * what the person reads before adding a module: a plan that does more than they say is refused
 * where it is read, at the import and at the add, not only by `extension check`, which an author
 * who means harm does not run.
 */
export function permissionProblems(plan: Plan, extension: Extension, path: string): string[] {
  const { permissions = {}, engines } = extension as {
    permissions?: {
      tables?: string[];
      routes?: string[];
      env?: string[];
      hooks?: string[];
      events?: string[];
      services?: string[];
      asks?: string[];
      answers?: string[];
      workflows?: string[];
    };
    engines?: Parameters<typeof toolEngine>[0];
  };
  const problems: string[] = [];
  for (const operation of plan.operations) {
    const said = announcedBy(operation);
    const { list, name } = said;
    if (list !== undefined && !(permissions[list] ?? []).includes(name)) {
      problems.push(`extension.json: permissions.${list} does not name ${name}, which ${path} has`);
    }
    // An older tool has no such point: it must not offer the extension.
    const since = sinceOf(said);
    const engine = toolEngine(engines);
    if (since !== undefined && (engine === undefined || engineVersion(engine) < since)) {
      problems.push(
        `extension.json: engines["neithly-studio"] has to be >=${since} or later, the first version with ${said.point ?? "the types of tables"}`,
      );
    }
  }
  return [...new Set(problems)];
}
