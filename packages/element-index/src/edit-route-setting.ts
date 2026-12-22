import { schemaOf } from "./edit-fields";
import { quoted, refuse, type Writer } from "./edit-writer";
import { settingOf } from "./read-file";
import {
  checkRoutePath,
  NEW_ROUTE_METHODS,
  type NewRouteMethod,
  parameterZod,
  pathParametersOf,
} from "./route-path";
import { say } from "./say";

// The route a workflow says, and the fields of its input that come with its path. Its controller
// is changed with it (edit-route.ts).

export interface WorkflowRoute {
  method: NewRouteMethod;
  path: string;
}

/** The route and the input of the workflow at place `at`, as its file says them. */
export function declaredRoute(writer: Writer, at: number) {
  const workflow = writer.workflows[at];
  const trigger = workflow?.indexed.trigger;
  const object = workflow?.object;
  if (!object || trigger?.type !== "http") return refuse(say("route.differs"));
  const route = settingOf(writer.source, object, "route");
  const input = settingOf(writer.source, object, "input");
  const { method, path } = trigger;
  if (
    route?.name !== "ObjectExpression" ||
    input?.name !== "VariableName" ||
    path === undefined ||
    !(NEW_ROUTE_METHODS as readonly string[]).includes(method ?? "")
  ) {
    return refuse(say("route.differs"));
  }
  const old: WorkflowRoute = { method: method as NewRouteMethod, path };
  return { route, input: writer.source.of(input), old };
}

/**
 * The fields of the input with the path: one for each new parameter it does not have, and none
 * left for a parameter the path no longer has, unless the file reads it or its type was changed.
 */
function moveFields(writer: Writer, at: number, old: WorkflowRoute, route: WorkflowRoute) {
  const before = pathParametersOf(old.path);
  const after = pathParametersOf(route.path);
  const added = after.filter((name) => !before.includes(name));
  const removed = before.filter((name) => !after.includes(name));
  if (added.length === 0 && removed.length === 0) return;
  const { object } = schemaOf(writer, { workflow: at });
  const fields = writer.source.properties(object);
  const unused = removed.filter((name) => {
    const value = fields.get(name);
    const mentions = writer.text.match(new RegExp(String.raw`\b${name}\b`, "g"))?.length ?? 0;
    const inPath = old.path.match(new RegExp(String.raw`:${name}\b`, "g"))?.length ?? 0;
    // Its own line and the path: anything more reads it.
    return value && writer.source.of(value) === parameterZod(name) && mentions === inPath + 1;
  });
  const missing = added.filter((name) => !fields.has(name));
  if (missing.length === 0 && unused.length === 0) return;
  // Written again whole: several changes of one object would overlap. The formatter lays it out.
  const kept = object.getChildren("Property").filter((property) => {
    const key = writer.source.entry(property)?.key;
    return key === undefined || !unused.includes(key);
  });
  const lines = [
    ...kept.map((property) => writer.source.of(property)),
    ...missing.map((name) => `${name}: ${parameterZod(name)}`),
  ];
  writer.change(object.from, object.to, lines.length === 0 ? "{}" : `{ ${lines.join(", ")} }`);
}

/** Writes `route` in the workflow at place `at`; nothing when it says it already. */
export function setRoute(writer: Writer, at: number, route: WorkflowRoute) {
  const refusal = checkRoutePath(route.path);
  if (refusal) refuse(refusal);
  const read = declaredRoute(writer, at);
  if (read.old.method === route.method && read.old.path === route.path) return;
  writer.change(
    read.route.from,
    read.route.to,
    `{ method: ${quoted(route.method)}, path: ${quoted(route.path)} }`,
  );
  moveFields(writer, at, read.old, route);
}
