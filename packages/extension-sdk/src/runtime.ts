import { createHash, timingSafeEqual } from "node:crypto";

import type {
  Access,
  AuthUser,
  ExtensionContext,
  ExtensionProvider,
  ExtensionRequest,
  ExtensionRoute,
  RateLimit,
  RouteContext,
  RouteInput,
  RouteResult,
  Settings,
} from "./index";

/**
 * What runs a route of an extension, whatever the framework mounts it (ADR 0051): the rate limit,
 * the access, the input, the middleware, the handler. An adapter (`./nestjs`) only turns its
 * request into `RawRequest` and the result into its answer.
 */

/** An extension as the application lists it: the tool writes that list on each install. */
export type InstalledExtension = {
  slug: string;
  settings: Settings;
  /** The variables it declares, read from the environment of the process. */
  env?: readonly string[];
  routes?: readonly ExtensionRoute[];
  providers?: readonly ExtensionProvider[];
  /** What the person changed on a route after install, by `METHOD /path` as the extension says it. */
  overrides?: Record<string, RouteOverride>;
};

/** Kept apart from the files of the extension, so that its updates keep them. */
export type RouteOverride = { path?: `/${string}`; access?: Access; rateLimit?: RateLimit | null };

export type RawRequest = ExtensionRequest & {
  body: unknown;
  query: unknown;
  params: unknown;
};

/** A route as it is mounted: its overrides applied, with the extension it belongs to. */
export type MountedRoute = {
  extension: InstalledExtension;
  route: ExtensionRoute;
  path: `/${string}`;
  access: Access;
  rateLimit: RateLimit | undefined;
};

/** The routes to mount: those enabled by the settings, with the overrides of the person. */
export function routesToMount(extensions: readonly InstalledExtension[]): MountedRoute[] {
  return extensions.flatMap((extension) =>
    (extension.routes ?? [])
      .filter((route) => route.enabled?.(extension.settings) ?? true)
      .map((route) => {
        const override = extension.overrides?.[`${route.method} ${route.path}`];
        const rateLimit =
          override?.rateLimit === null ? undefined : (override?.rateLimit ?? route.rateLimit);
        return {
          extension,
          route,
          path: override?.path ?? route.path,
          access: override?.access ?? route.access,
          rateLimit,
        };
      }),
  );
}

const digest = (text: string) => createHash("sha256").update(text).digest();

/** Whether `given` is the key of the application, compared in a time that tells nothing of it. */
function isKey(given: string | undefined, key: string | undefined) {
  const matches =
    key !== undefined && given !== undefined && timingSafeEqual(digest(given), digest(key));
  return matches;
}

/** Counts by window, per route and caller, in this process: enough for one instance. */
export class RateLimiter {
  private readonly windows = new Map<string, { start: number; count: number }>();

  constructor(private readonly now: () => number = Date.now) {}

  /** Whether one more request is allowed, counting it. */
  allow(key: string, limit: RateLimit) {
    const now = this.now();
    const window = this.windows.get(key);
    if (window === undefined || now - window.start >= limit.seconds * 1000) {
      this.windows.set(key, { start: now, count: 1 });
      return true;
    }
    window.count += 1;
    return window.count <= limit.requests;
  }
}

/** The context every handler of `extension` gets: its variables, its settings, the services. */
export function contextOf(
  extension: InstalledExtension,
  services: Record<string, unknown>,
  environment: Record<string, string | undefined> = process.env,
): ExtensionContext {
  const env = Object.fromEntries((extension.env ?? []).map((name) => [name, environment[name]]));
  return { env, settings: extension.settings, services };
}

/** The first user an auth provider of any installed extension recognises. */
export async function userOf(
  request: ExtensionRequest,
  extensions: readonly InstalledExtension[],
  services: Record<string, unknown>,
  environment: Record<string, string | undefined> = process.env,
): Promise<AuthUser | null> {
  for (const extension of extensions) {
    for (const provider of extension.providers ?? []) {
      if (provider.kind !== "auth") continue;
      const user = await provider.authenticate(
        request,
        contextOf(extension, services, environment),
      );
      if (user) return user;
    }
  }
  return null;
}

const refused = (status: number, message: string): RouteResult => ({ status, body: { message } });

/** Answers a request to a mounted route. */
export async function runRoute(
  mounted: MountedRoute,
  request: RawRequest,
  all: readonly InstalledExtension[],
  services: Record<string, unknown>,
  limiter: RateLimiter,
  /** Where the variables are read: the process, but for the tests. */
  environment: Record<string, string | undefined> = process.env,
): Promise<RouteResult> {
  const { route, access, rateLimit, extension } = mounted;
  const at = `${route.method} ${mounted.path}`;
  if (rateLimit && !limiter.allow(`${at} ${request.ip ?? ""}`, rateLimit)) {
    return {
      status: 429,
      body: { message: "Too many requests: try again later" },
      headers: { "retry-after": String(rateLimit.seconds) },
    };
  }

  let user: AuthUser | null = null;
  if (access === "key") {
    if (!isKey(request.headers["x-api-key"], environment.API_KEY)) {
      return refused(401, "This route needs the key of the API in x-api-key");
    }
  } else if (access !== "public") {
    user = await userOf(request, all, services, environment);
    if (!user) return refused(401, "This route needs a user who is signed in");
    if (typeof access === "object" && !(user.roles ?? []).includes(access.role)) {
      return refused(403, `This route needs the role ${access.role}`);
    }
  }

  const input = route.input ?? {};
  const parsed: Partial<Record<keyof RouteInput, unknown>> = {};
  const issues: { in: string; path: string; message: string }[] = [];
  for (const part of ["body", "query", "params", "headers"] as const) {
    const schema = input[part];
    if (!schema) continue;
    const read = schema.safeParse(request[part]);
    if (read.success) parsed[part] = read.data;
    else {
      for (const issue of read.error.issues) {
        issues.push({ in: part, path: issue.path.join("."), message: issue.message });
      }
    }
  }
  if (issues.length > 0)
    return { status: 400, body: { message: "The request is not valid", issues } };

  const context: RouteContext<RouteInput> = {
    ...contextOf(extension, services, environment),
    body: parsed.body,
    query: parsed.query,
    params: parsed.params,
    headers: parsed.headers,
    request,
    user,
  } as RouteContext<RouteInput>;
  const chain = [...(route.middleware ?? [])];
  const next = async (): Promise<RouteResult> => {
    const middleware = chain.shift();
    return middleware ? middleware(context, next) : route.handle(context);
  };
  return next();
}
