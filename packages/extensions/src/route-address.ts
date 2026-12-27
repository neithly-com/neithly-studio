import type { Lock, LockedExtension } from "./lock";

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

/**
 * The routes of `key` another extension of the same application answers already, the paths the person
 * gave included: the first one mounted would answer, and the other never.
 */
export function takenRoutes(lock: Lock, key: string) {
  const own = lock.extensions[key];
  if (own === undefined) return [];
  const answered = (locked: LockedExtension) =>
    locked.routes.map(({ method, path }) => {
      const now = addressOf(locked, locked.overrides[`${method} ${path}`]?.path ?? path);
      return { at: `${method} ${now}`, shape: `${method} ${shapeOf(now)}` };
    });
  return Object.entries(lock.extensions).flatMap(([other, locked]) => {
    if (other === key || !locked.apps.some((app) => own.apps.includes(app))) return [];
    const theirs = new Set(answered(locked).map((route) => route.shape));
    return answered(own)
      .filter((route) => theirs.has(route.shape))
      .map(
        (route) =>
          `${key} and ${other} would both answer ${route.at}: give that route of ${other} another path first`,
      );
  });
}
