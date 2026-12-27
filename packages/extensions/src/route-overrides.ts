import type { LockedOverride } from "./lock";
import { messageText } from "./messages";
import { shapeOf } from "./route-address";
import { given, ownKeys } from "./written-keys";

type Route = { method: string; path: string };

type Settings = Pick<LockedOverride, "access" | "rateLimit">;

/**
 * A route a plan brings while it takes out one the project had set: it may be the same under another
 * address, so it comes closed until a person says who may call it.
 */
export type ClosedRoute = Settings & {
  /** `METHOD /path`, as the new version says it. */
  route: string;
  /** The route it may replace, whose access and rate limit are those beside. */
  from: string;
  /** Who may call it as its author wrote it; null when that is not one word (`{ role }`, a constant). */
  own: "public" | "key" | "user" | null;
};

/** Who may call a route, read in its file without running it. */
function accessWritten(text: string): ClosedRoute["own"] {
  const call = /\b(?:defineRoute|route\.[a-z]+)(?=\s*\()/.exec(text)?.[0];
  if (call === undefined) return null;
  const access = given(ownKeys(text, call), "access");
  return access === "public" || access === "key" || access === "user" ? access : null;
}

/** What a person chose for such a route: the settings of the one it may replace, or its author's. */
export type OpenRoute = "before" | "extension";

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

const settingsOf = ({ access, rateLimit }: LockedOverride): Settings => ({
  ...(access === undefined ? {} : { access }),
  ...(rateLimit === undefined ? {} : { rateLimit }),
});

/** How alike two routes are: the method first, then the steps of their paths they start with. */
function likeness(one: string, other: string) {
  const [method, path = ""] = shapeOfKey(one).split(" ");
  const [otherMethod, otherPath = ""] = shapeOfKey(other).split(" ");
  const steps = path.split("/");
  const otherSteps = otherPath.split("/");
  const apart = steps.findIndex((step, at) => step !== otherSteps[at]);
  return (method === otherMethod ? 1000 : 0) + (apart === -1 ? steps.length : apart);
}

/** Of `keys`, the one most like `key`: the first of them when several are as much. */
const mostAlike = (key: string, keys: readonly string[]) =>
  keys.reduce((best, each) => (likeness(key, each) > likeness(key, best) ? each : best));

export type CarriedRoutes = {
  /** The routes of its new plan. */
  routes: readonly (Route & { file: string })[];
  /** Those of the plan installed: none for a first install. */
  installed: readonly Route[];
  /** What a person chose for the routes that come closed, by `METHOD /path`. */
  open?: Readonly<Record<string, OpenRoute>>;
  /** The text of a file of the extension. */
  textOf: (file: string) => string | undefined;
};

/**
 * What the project changed on the routes of an extension, over the routes of its new plan. A route
 * that only renames its parameters is the same one for who calls it: it keeps everything, as long as
 * one route alone can be it.
 *
 * The settings of a route that goes stay in the lock, for the day a version or a setting brings it
 * back. When it had an access or a rate limit, the routes that arrive with this plan come closed,
 * each beside the one it is most like, until a person opens it.
 */
export function carryOverrides(
  overrides: Readonly<Record<string, LockedOverride>>,
  { routes, installed, open = {}, textOf }: CarriedRoutes,
) {
  const known = new Set(routes.map(keyOf));
  const had = new Set(installed.map(keyOf));
  const keys = Object.keys(overrides);
  const gone = keys.filter((key) => !known.has(key));
  const free = [...known].filter((key) => overrides[key] === undefined);
  const next = new Map<string, LockedOverride>();
  const warnings: string[] = [];
  const lost: string[] = [];
  for (const [key, override] of Object.entries(overrides)) {
    const to = known.has(key) ? key : renamedRoute(key, gone, free);
    if (to !== undefined && to !== key) {
      next.set(to, carried(override, key, to));
      warnings.push(messageText({ code: "overrideMoved", route: key, to }));
      continue;
    }
    next.set(key, override);
    // One that went with an earlier plan was said then.
    if (to === key || !had.has(key)) continue;
    warnings.push(messageText({ code: "overrideGone", route: key }));
    if (Object.keys(settingsOf(override)).length > 0) lost.push(key);
  }
  const closed: ClosedRoute[] = [];
  if (lost.length > 0) {
    const left = [...had].filter((key) => !known.has(key));
    const arriving = [...known].filter((key) => !had.has(key) && !next.has(key));
    // One the project had set nothing on, whose parameters alone are renamed, does not arrive.
    const renamed = new Set(
      left.filter((key) => !lost.includes(key)).map((key) => renamedRoute(key, left, arriving)),
    );
    for (const route of arriving) {
      if (renamed.has(route)) continue;
      const from = mostAlike(route, lost);
      const settings = settingsOf(overrides[from] ?? {});
      const file = routes.find((each) => keyOf(each) === route)?.file ?? "";
      closed.push({ route, from, own: accessWritten(textOf(file) ?? ""), ...settings });
      if (open[route] === "extension") continue;
      next.set(route, open[route] === "before" ? settings : { access: "closed" });
    }
  }
  return { overrides: Object.fromEntries(next), warnings, closed };
}
