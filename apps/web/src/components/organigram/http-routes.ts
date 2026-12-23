/** A route another application of the project answers, as a workflow of it declares it. */
export interface KnownRoute {
  method: string;
  /** `/invoices/:id`, as the workflow writes it. */
  path: string;
}

/** `GET /invoices/:id`: how a route is named in the list and in the field. */
export const routeLabel = (route: KnownRoute) => `${route.method.toUpperCase()} ${route.path}`;

/**
 * The segments of a path as written in code, cut at the slashes outside a `${…}`: the expression
 * of a parameter may hold one (`${input.a / input.b}`), which cuts nothing.
 */
function segmentsOf(path: string) {
  const segments: string[] = [];
  let depth = 0;
  let current = "";
  for (let at = 0; at < path.length; at += 1) {
    const char = path[at]!;
    if (char === "$" && path[at + 1] === "{") {
      depth += 1;
      current += "${";
      at += 1;
    } else if (char === "{" && depth > 0) {
      depth += 1;
      current += char;
    } else if (char === "}" && depth > 0) {
      depth -= 1;
      current += char;
    } else if (char === "/" && depth === 0) {
      segments.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  segments.push(current);
  return segments.filter((segment) => segment !== "");
}

const EXPRESSION = /^\$\{([\s\S]+)\}$/;

/**
 * What a written path gives each parameter of a route, in order: the expression inside `${…}`, or
 * none for one still written `:id`. Undefined when the path is not that route's: another length,
 * another fixed segment, or an expression where the route has a fixed one.
 */
export function parametersOf(route: string, written: string) {
  const wanted = segmentsOf(route);
  const given = segmentsOf(written);
  if (wanted.length !== given.length) return undefined;
  const values: { name: string; value: string | undefined }[] = [];
  for (const [index, segment] of wanted.entries()) {
    const found = given[index]!;
    if (segment.startsWith(":")) {
      const expression = EXPRESSION.exec(found)?.[1];
      if (expression === undefined && found !== segment) return undefined;
      values.push({ name: segment.slice(1), value: expression?.trim() });
    } else if (found !== segment) {
      return undefined;
    }
  }
  return values;
}

/** The route of `routes` a method and a written path name; none for a call written by hand. */
export function routeOfCall(
  routes: readonly KnownRoute[],
  method: string | undefined,
  written: string,
) {
  return routes.find(
    (route) =>
      route.method.toUpperCase() === method?.toUpperCase() &&
      parametersOf(route.path, written) !== undefined,
  );
}

/**
 * A route as the path of a call: each parameter that has an expression written `${…}`, the others
 * left as `:id` until one is given.
 */
export function pathOfRoute(
  route: string,
  values: Readonly<Record<string, string | undefined>> = {},
) {
  const segments = segmentsOf(route).map((segment) => {
    if (!segment.startsWith(":")) return segment;
    const value = values[segment.slice(1)]?.trim();
    return value ? `\${${value}}` : segment;
  });
  return `/${segments.join("/")}`;
}

/** An element of the index of a branch, as far as the routes are read from it. */
interface IndexedRouteSource {
  kind: string;
  path: string;
  trigger?: { type: string; method?: string; path?: string };
}

/**
 * The routes the workflows of an application answer (`apps/<slug>/…`), each once whatever its
 * versions, in the order of their path. The index reads the others (a controller written by hand,
 * a module's, another language's) nowhere the console reads them: none then, and the call says
 * its path.
 */
export function routesOf(slug: string, elements: readonly IndexedRouteSource[]) {
  const found = new Map<string, KnownRoute>();
  for (const element of elements) {
    const { trigger } = element;
    if (
      element.kind !== "workflow" ||
      !element.path.startsWith(`apps/${slug}/`) ||
      trigger?.type !== "http" ||
      !trigger.method ||
      !trigger.path
    ) {
      continue;
    }
    const route = { method: trigger.method.toUpperCase(), path: trigger.path };
    found.set(routeLabel(route), route);
  }
  const routes = [...found.values()].toSorted(
    (a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method),
  );
  return routes.length > 0 ? routes : undefined;
}
