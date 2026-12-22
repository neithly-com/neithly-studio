import { say } from "./say";

// The method and the path of a route: what a workflow and the controller that serves it say.

/** The methods the route of a new workflow answers. */
export const NEW_ROUTE_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;
export type NewRouteMethod = (typeof NEW_ROUTE_METHODS)[number];

/** A parameter of a path, as Nest and the engine write it: `:id`, alone between two `/`. */
const PARAMETER = /^:[A-Za-z_]\w*$/;

/** The parameters of a route's path, in their order: `/orders/:id/lines/:line` gives `id`, `line`. */
export function pathParametersOf(path: string) {
  return path
    .split("/")
    .filter((segment) => PARAMETER.test(segment))
    .map((segment) => segment.slice(1));
}

/** The zod a parameter of a path is first given: an uuid when it names a row (`:id`, `:orderId`). */
export const parameterZod = (name: string) => (/^id$|Id$/.test(name) ? "z.uuid()" : "z.string()");

/** Why the path of a route cannot be written as given, or nothing. */
export function checkRoutePath(path: string): string | undefined {
  if (!path.startsWith("/")) return say("create.pathStart");
  const segments = path.split("/");
  if (segments.some((segment) => segment.includes(":") && !PARAMETER.test(segment))) {
    return say("create.pathParameter");
  }
  const parameters = pathParametersOf(path);
  const twice = parameters.find((name, at) => parameters.indexOf(name) !== at);
  if (twice !== undefined) return say("create.pathTwice", { name: twice });
  const plain = segments.filter((segment) => !PARAMETER.test(segment)).join("/");
  if (!/^[\w\-.~/]*$/.test(plain)) return say("create.pathCharacters");
  return undefined;
}
