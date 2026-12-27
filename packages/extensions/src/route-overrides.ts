import { withoutComments } from "./code-text";
import type { LockedOverride } from "./lock";
import { messageText } from "./messages";
import type { Plan } from "./plan";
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
  const written = withoutComments(text);
  const call = /\b(?:defineRoute|route\.[a-z]+)(?=\s*\()/.exec(written)?.[0];
  if (call === undefined) return null;
  const access = given(ownKeys(written, call), "access");
  return access === "public" || access === "key" || access === "user" ? access : null;
}

/** What a person chose for such a route: the settings of the one it may replace, or its author's. */
export type OpenRoute = "before" | "extension";

const PARAMETER = /:[A-Za-z0-9_]+/g;

/** The routes a plan brings. */
export const routesOf = ({ operations }: Pick<Plan, "operations">) =>
  operations.flatMap((each) =>
    each.op === "route" ? [{ method: each.method, path: each.path, file: each.file }] : [],
  );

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
  /** The settings the project loses on other extensions by the same change, by `METHOD /path`. */
  elsewhere?: Readonly<Record<string, Settings>>;
  /** The text of a file of the extension. */
  textOf: (file: string) => string | undefined;
};

/** The routes that go, those that come, and those that only change the names of their parameters. */
function changeOf(installed: readonly Route[], routes: readonly Route[]) {
  const known = new Set(routes.map(keyOf));
  const had = new Set(installed.map(keyOf));
  const gone = [...had].filter((key) => !known.has(key));
  const fresh = [...known].filter((key) => !had.has(key));
  const renames = new Map<string, string>();
  for (const key of gone) {
    const to = renamedRoute(key, gone, fresh);
    if (to !== undefined) renames.set(key, to);
  }
  const taken = new Set(renames.values());
  return { known, had, renames, arriving: fresh.filter((key) => !taken.has(key)) };
}

/** The access and the limits the project set on routes that go with this very change. */
export function settingsLost(
  overrides: Readonly<Record<string, LockedOverride>>,
  installed: readonly Route[],
  routes: readonly Route[],
): Record<string, Settings> {
  const { known, had, renames } = changeOf(installed, routes);
  return Object.fromEntries(
    Object.entries(overrides).flatMap(([key, override]) => {
      const settings = settingsOf(override);
      const goes = had.has(key) && !known.has(key) && !renames.has(key);
      return goes && Object.keys(settings).length > 0 ? [[key, settings]] : [];
    }),
  );
}

/**
 * What the project changed on the routes of an extension, over the routes of its new plan. A route
 * that only renames its parameters is the same one for who calls it: it keeps everything, as long as
 * one route alone can be it.
 *
 * The settings of a route that goes stay in the lock, for the day a version or a setting brings it
 * back. As long as an access or a limit waits there, or goes with another extension of the same
 * change, a route that arrives comes closed, beside the one it is most like, until a person opens it.
 */
export function carryOverrides(
  overrides: Readonly<Record<string, LockedOverride>>,
  { routes, installed, open = {}, elsewhere = {}, textOf }: CarriedRoutes,
) {
  const { known, had, renames, arriving } = changeOf(installed, routes);
  const waiting = Object.keys(overrides).filter((key) => !had.has(key));
  const next = new Map<string, LockedOverride>();
  const back = new Map<string, LockedOverride>();
  const lost = new Map<string, Settings>();
  const warnings: string[] = [];
  const stays = (key: string, override: LockedOverride) => {
    next.set(key, override);
    const settings = settingsOf(override);
    if (Object.keys(settings).length > 0) lost.set(key, settings);
  };
  for (const [key, override] of Object.entries(overrides)) {
    if (!had.has(key)) {
      const to = known.has(key) ? key : renamedRoute(key, waiting, arriving);
      if (to === undefined) stays(key, override);
      // Unless a route installed takes its name: what was set on that one is the more recent.
      else if (arriving.includes(to)) back.set(to, carried(override, key, to));
      continue;
    }
    const to = renames.get(key);
    if (known.has(key)) next.set(key, override);
    else if (to === undefined) {
      stays(key, override);
      warnings.push(messageText({ code: "overrideGone", route: key }));
    } else {
      next.set(to, carried(override, key, to));
      warnings.push(messageText({ code: "overrideMoved", route: key, to }));
    }
  }
  for (const [key, settings] of Object.entries(elsewhere)) {
    if (!lost.has(key)) lost.set(key, settings);
  }
  const closed: ClosedRoute[] = [];
  for (const route of arriving) {
    const was = back.get(route);
    if (lost.size === 0) {
      if (was === undefined) continue;
      next.set(route, was);
      warnings.push(messageText({ code: "overrideBack", route }));
      continue;
    }
    // Its own settings, when it had some, say more than those of a route it is like.
    const own = settingsOf(was ?? {});
    const itself = Object.keys(own).length > 0 || lost.has(route);
    const from = itself ? route : mostAlike(route, [...lost.keys()]);
    const settings = Object.keys(own).length > 0 ? own : (lost.get(from) ?? {});
    const file = routes.find((each) => keyOf(each) === route)?.file ?? "";
    closed.push({ route, from, own: accessWritten(textOf(file) ?? ""), ...settings });
    const path = was?.path === undefined ? {} : { path: was.path };
    if (open[route] === "before") next.set(route, { ...path, ...settings });
    else if (open[route] !== "extension") {
      // Its own limit stays with it, for the day a person opens it.
      const { rateLimit } = own;
      const limit = rateLimit === undefined ? {} : { rateLimit };
      next.set(route, { ...path, access: "closed", ...limit });
    } else if (was?.path !== undefined) next.set(route, path);
  }
  return { overrides: Object.fromEntries(next), warnings, closed };
}
