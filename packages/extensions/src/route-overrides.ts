import type { LockedOverride } from "./lock";
import { messageText } from "./messages";
import { shapeOf } from "./route-address";

type Route = { method: string; path: string };

/** A route whose access or rate limit the project set, and that a plan takes out. */
export type DroppedRoute = Pick<LockedOverride, "access" | "rateLimit"> & {
  /** `METHOD /path`, as the version installed says it. */
  route: string;
};

const PARAMETER = /:[A-Za-z0-9_]+/g;

const keyOf = ({ method, path }: Route) => `${method} ${path}`;

/** The method stays apart: `shapeOf` lowers the case of a path. */
function shapeOfKey(key: string) {
  const [method = "", path = ""] = key.split(" ");
  return `${method} ${shapeOf(path)}`;
}

/**
 * The route of `free` that one of `gone` is under other parameter names, for who calls it the same
 * one: none when it could be several, or when several could be it.
 */
export function renamedRoute(key: string, gone: readonly string[], free: readonly string[]) {
  const alike = (other: string) => shapeOfKey(other) === shapeOfKey(key);
  const [to, ...others] = free.filter(alike);
  return others.length === 0 && gone.filter(alike).length === 1 ? to : undefined;
}

/** The address the person gave, with the parameters under the names the handler now reads. */
function withParametersOf(path: string, before: string, after: string) {
  const names = after.match(PARAMETER) ?? [];
  const renamed = new Map((before.match(PARAMETER) ?? []).map((name, at) => [name, names[at]]));
  return path.replace(PARAMETER, (name) => renamed.get(name) ?? name);
}

function carried(override: LockedOverride, before: string, after: string): LockedOverride {
  if (override.path === undefined) return override;
  return { ...override, path: withParametersOf(override.path, before, after) };
}

/**
 * What the project changed on the routes of an extension, over the routes of its new plan. A route
 * that only renames its parameters is the same one for who calls it: it keeps everything, as long as
 * one route alone can be it. The rest goes with its route, and is said.
 */
export function carryOverrides(
  overrides: Readonly<Record<string, LockedOverride>>,
  routes: readonly Route[],
) {
  const known = new Set(routes.map(keyOf));
  const keys = Object.keys(overrides);
  const gone = keys.filter((key) => !known.has(key));
  const free = [...known].filter((key) => overrides[key] === undefined);
  const next = new Map<string, LockedOverride>();
  const warnings: string[] = [];
  const dropped: DroppedRoute[] = [];
  for (const [key, override] of Object.entries(overrides)) {
    if (known.has(key)) {
      next.set(key, override);
      continue;
    }
    const to = renamedRoute(key, gone, free);
    if (to !== undefined) {
      next.set(to, carried(override, key, to));
      warnings.push(messageText({ code: "overrideMoved", route: key, to }));
      continue;
    }
    warnings.push(messageText({ code: "overrideGone", route: key }));
    const { access, rateLimit } = override;
    if (access === undefined && rateLimit === undefined) continue;
    dropped.push({
      route: key,
      ...(access === undefined ? {} : { access }),
      ...(rateLimit === undefined ? {} : { rateLimit }),
    });
  }
  return { overrides: Object.fromEntries(next), warnings, dropped };
}
