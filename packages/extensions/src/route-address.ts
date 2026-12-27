import type { LockedExtension } from "./lock";

/** Where a route of `locked` answers, under its base address (the global prefix is the project's). */
export const addressOf = (locked: Pick<LockedExtension, "baseAddress">, path: string) =>
  `${locked.baseAddress ?? ""}${path === "/" && locked.baseAddress ? "" : path}`;

/**
 * A path as the requests that match it see it: neither the names of its parameters, nor its case,
 * nor a slash at its end make a difference to Express.
 */
export const shapeOf = (path: string) =>
  path
    .toLowerCase()
    .replace(/(.)\/$/, "$1")
    .replace(/:[a-z0-9_]+/g, ":");

/** The routes of a plan, by what their author calls them: `GET /orders`. */
export const routesOf = (
  operations: readonly { op: string; method?: string; path?: string }[],
): string[] =>
  operations.flatMap(({ op, method, path }) => (op === "route" ? [`${method} ${path}`] : []));

/** The routes of the project, each at the address the person gave it. */
export const lockedRoutes = (
  locked: Pick<LockedExtension, "baseAddress" | "overrides" | "routes">,
) =>
  locked.routes.map(({ method, path }) => {
    const original = `${method} ${path}`;
    return {
      original,
      name: `${method} ${addressOf(locked, locked.overrides[original]?.path ?? path)}`,
    };
  });
