import { createHash, timingSafeEqual } from "node:crypto";

import type { z } from "zod";

import type {
  Access,
  AuthUser,
  CreatedPerson,
  ExtensionContext,
  ExtensionHook,
  ExtensionNode,
  ExtensionProvider,
  ExtensionRequest,
  ExtensionRoute,
  RateLimit,
  RouteContext,
  RouteInput,
  RouteResult,
  Settings,
  SimulationRequest,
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
  /** Its nodes of the visual editor, by the name of their file (`hash-password`). */
  nodes?: Record<string, ExtensionNode>;
  /** What it plugs into the hook points of the application (ADR 0076). */
  hooks?: readonly ExtensionHook[];
  /** What the person changed on a route after install, by `METHOD /path` as the extension says it. */
  overrides?: Record<string, RouteOverride>;
  /**
   * The extensions of the application, by their key (`neithly-com--profiles`), that it declared as
   * required or integrated: the only ones whose service it may ask for (ADR 0091).
   */
  uses?: readonly string[];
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

const RANK = { first: 0, last: 2 };

/**
 * The hooks of the extensions at a point, each with its extension, in the order they run: those
 * that ask to be first, those that ask nothing, those that ask to be last, and among them the order
 * of the list.
 */
export function hooksAt<At extends ExtensionHook["at"]>(
  extensions: readonly InstalledExtension[],
  at: At,
) {
  const rank = (hook: ExtensionHook) => (hook.order ? RANK[hook.order] : 1);
  return extensions
    .flatMap((extension) =>
      (extension.hooks ?? [])
        .filter((hook): hook is Extract<ExtensionHook, { at: At }> => hook.at === at)
        .map((hook) => ({ extension, hook })),
    )
    .sort((a, b) => rank(a.hook) - rank(b.hook));
}

/** Whether a path is one of the admin API, as Express matches it: whatever the case. */
export const isAdminPath = (path: string) => /^\/admin\/v1(\/|$)/i.test(path);

/**
 * What no extension sees at `api.request@1`: one that answers everything would cut the application
 * off from the tool (its admin API), or have it restarted (the reading of its health). Whoever calls
 * this must let nothing else answer under the admin API: that route would skip the hooks.
 */
const isUnhooked = ({ method, path }: ExtensionRequest) =>
  isAdminPath(path) || (/^(GET|HEAD)$/i.test(method) && /^\/health\/?$/i.test(path));

/** A hook that threw, and the extension it is from. */
export class HookError extends Error {
  readonly extension: string;

  constructor(extension: string, cause: unknown) {
    super(`The hook api.request@1 of ${extension} failed`, { cause });
    this.extension = extension;
  }
}

/** The answer an extension gives in place of the route of a request, none when all let it go on. */
export async function answerBefore(
  request: ExtensionRequest,
  extensions: readonly InstalledExtension[],
  services: Record<string, unknown>,
  environment: Record<string, string | undefined> = process.env,
): Promise<RouteResult | undefined> {
  if (isUnhooked(request)) return undefined;
  for (const { extension, hook } of hooksAt(extensions, "api.request@1")) {
    try {
      const result = await hook.run(request, contextOf(extension, services, environment));
      if (result) return result;
    } catch (error) {
      throw new HookError(extension.slug, error);
    }
  }
  return undefined;
}

/**
 * Tells the extensions that the application has made a person (`api.person-created@1`): each hook
 * runs, and all of them do even if one fails; the failures come back as one error, so that the
 * application does not let the person in with something kept under their id.
 */
export async function personCreated(
  person: CreatedPerson,
  extensions: readonly InstalledExtension[],
  services: Record<string, unknown>,
  environment: Record<string, string | undefined> = process.env,
): Promise<void> {
  const failed: string[] = [];
  for (const { extension, hook } of hooksAt(extensions, "api.person-created@1")) {
    try {
      await hook.run(person, contextOf(extension, services, environment));
    } catch (error) {
      console.error(`The hook api.person-created@1 of ${extension.slug} failed`, error);
      failed.push(extension.slug);
    }
  }
  if (failed.length > 0) {
    throw new Error(`What ${failed.join(", ")} kept for the person could not be cleared`);
  }
}

/** The extensions that answer a simulation (`api.simulation@1`), by their key. */
export function simulatorsOf(extensions: readonly InstalledExtension[]): string[] {
  return [
    ...new Set(hooksAt(extensions, "api.simulation@1").map(({ extension }) => extension.slug)),
  ];
}

/**
 * What the extension `slug` says a role, some profiles and a person could do (`api.simulation@1`):
 * the answer of its first hook, which the application cuts to its closed schema. Throws when the
 * extension has none, so that a mistake is not read as "nothing to simulate".
 */
export async function simulate(
  slug: string,
  input: SimulationRequest,
  extensions: readonly InstalledExtension[],
  services: Record<string, unknown>,
  environment: Record<string, string | undefined> = process.env,
): Promise<unknown> {
  const found = hooksAt(extensions, "api.simulation@1").find(
    ({ extension }) => extension.slug === slug,
  );
  if (!found) throw new Error(`${slug} has no hook at api.simulation@1`);
  try {
    return await found.hook.run(input, contextOf(found.extension, services, environment));
  } catch (error) {
    throw new Error(`The hook api.simulation@1 of ${slug} failed`, { cause: error });
  }
}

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
  const lent = (services as { [LENT]?: Record<string, unknown> })[LENT] ?? {};
  const installed = (lent as { [INSTALLED]?: ReadonlySet<string> })[INSTALLED];
  const use = (other: string): unknown => {
    // The tool writes the list of the extensions installed with the application. Without it nothing
    // can be said of an extension, and "absent" is never guessed: it would open what it narrows.
    if (installed === undefined) throw new Error("The list of the extensions installed is missing");
    // Only an extension the list does not hold is absent: the caller says what it does without it.
    if (!installed.has(other)) return undefined;
    // Installed but not declared (`requires` or `integrates`): a mistake of the project, and never
    // to be read as "not installed", or a right that another extension narrows would open.
    if (!extension.uses?.includes(other)) {
      throw new Error(
        `${extension.slug} reads ${other}, which it does not declare in requires or integrates`,
      );
    }
    // Declared and installed, yet not lent (it failed to build): never read as "not installed".
    if (lent[other] === undefined) {
      throw new Error(
        `The service of ${other} is not available: it lends none, or it failed to build (see the log)`,
      );
    }
    return lent[other];
  };
  return { env, settings: extension.settings, services, use, caller: callerOfRun() };
}

/** The person of the request that started the run of the workflow calling a node, if any. */
function callerOfRun(): { id: string; role: string | null } | undefined {
  const storage = (
    globalThis as {
      [key: symbol]: { getStore(): { id: string; role: string | null } | undefined } | undefined;
    }
  )[Symbol.for("nocode.workflow-caller")];
  return storage?.getStore();
}

/** Where the services the extensions lend each other ride on the services of the app, out of sight. */
export const LENT = Symbol.for("nocode.extension-lent");

/** Hidden on what is lent: the keys of every extension installed, lending a service or not. */
export const INSTALLED = Symbol.for("nocode.extension-installed");

/** Hidden on what is lent: the extensions whose service failed to build. */
export const FAILED = Symbol.for("nocode.extension-failed");

/** The services an extension declared (`uses`) and that failed to build: the application must not start. */
export function servicesMissing(
  extensions: readonly InstalledExtension[],
  lent: Record<string, unknown>,
): string[] {
  const failed = (lent as { [FAILED]?: readonly string[] })[FAILED] ?? [];
  return failed.filter((slug) => extensions.some((extension) => extension.uses?.includes(slug)));
}

/** A user, and the extension that recognised them: an id means something for its extension only. */
export type SignedIn = { user: AuthUser; extension: string };

/**
 * What the application knows of a person who is signed in (ADR 0069): the role it gave them, or why
 * it does not let them in. A project without the table of the people has none.
 */
export type PersonCheck = (
  signedIn: SignedIn,
) => Promise<{ role: string | null } | { refused: { status: 401 | 403; message: string } }>;

/** The first user an auth provider of any installed extension recognises, and which one did. */
export async function signedInOf(
  request: ExtensionRequest,
  extensions: readonly InstalledExtension[],
  services: Record<string, unknown>,
  environment: Record<string, string | undefined> = process.env,
): Promise<SignedIn | null> {
  for (const extension of extensions) {
    for (const provider of extension.providers ?? []) {
      if (provider.kind !== "auth") continue;
      const user = await provider.authenticate(
        request,
        contextOf(extension, services, environment),
      );
      if (user) return { user, extension: extension.slug };
    }
  }
  return null;
}

/**
 * The role a roles provider gives a person (ADR 0092): the first provider answers, and `null` when it
 * answers nothing. `undefined` only when no extension is installed that gives roles, so the
 * application keeps the role of its own table.
 */
export async function roleOf(
  userId: string,
  extensions: readonly InstalledExtension[],
  services: Record<string, unknown>,
  environment: Record<string, string | undefined> = process.env,
): Promise<string | null | undefined> {
  for (const extension of extensions) {
    for (const provider of extension.providers ?? []) {
      if (provider.kind !== "roles") continue;
      // A provider that answers nothing gives no role: only the absence of a provider keeps the
      // column of the application, never a provider that fails to answer.
      return (await provider.roleOf(userId, contextOf(extension, services, environment))) ?? null;
    }
  }
  return undefined;
}

/**
 * What the extensions lend to each other: the object each `service` provider builds, under the
 * folder key of its extension (read through `context.use`). A provider that throws lends nothing, and the others still do: a service is a convenience,
 * never what a right depends on being open.
 */
export function lentServices(
  extensions: readonly InstalledExtension[],
  services: Record<string, unknown>,
  environment: Record<string, string | undefined> = process.env,
): Record<string, unknown> {
  const lent: Record<string, Record<string, unknown>> = {};
  const failed: string[] = [];
  Object.defineProperty(lent, FAILED, { value: failed, enumerable: false });
  Object.defineProperty(lent, INSTALLED, {
    value: new Set(extensions.map((extension) => extension.slug)),
    enumerable: false,
  });
  // The contexts given to `build` see what is lent as it fills: a service reads the others when it
  // is called, not as it is built, so the order of the extensions does not matter.
  const view = { ...services };
  Object.defineProperty(view, LENT, { value: lent, enumerable: false });
  for (const extension of extensions) {
    for (const provider of extension.providers ?? []) {
      if (provider.kind !== "service") continue;
      try {
        lent[extension.slug] = {
          ...lent[extension.slug],
          ...provider.build(contextOf(extension, view, environment)),
        };
      } catch (error) {
        // Lends nothing: whoever asks for it finds it missing and refuses, and the application
        // does not start if an extension declared it (`servicesMissing`).
        failed.push(extension.slug);
        console.error(`The service of ${extension.slug} could not be built: ${String(error)}`);
      }
    }
  }
  return lent;
}

/** The role of a person by its id, and whether it passes every rule (ADR 0092); undefined when no provider says. */
export async function roleRefOf(
  userId: string,
  extensions: readonly InstalledExtension[],
  services: Record<string, unknown>,
  environment: Record<string, string | undefined> = process.env,
): Promise<{ id: string; bypass: boolean } | null | undefined> {
  for (const extension of extensions) {
    for (const provider of extension.providers ?? []) {
      if (provider.kind !== "roles" || !provider.roleRefOf) continue;
      return provider.roleRefOf(userId, contextOf(extension, services, environment));
    }
  }
  return undefined;
}

/**
 * Gives a person a role through the roles provider (ADR 0092). False when no extension gives roles:
 * the application then writes `auth_users.role` itself.
 */
export async function setRoleOf(
  userId: string,
  role: string | null,
  extensions: readonly InstalledExtension[],
  services: Record<string, unknown>,
  environment: Record<string, string | undefined> = process.env,
): Promise<boolean> {
  for (const extension of extensions) {
    for (const provider of extension.providers ?? []) {
      if (provider.kind !== "roles") continue;
      // A roles provider that cannot give a role: the column the application would write is not
      // read once a core answers, so writing it would say "done" and change nothing.
      if (!provider.setRole)
        throw new Error(`The roles of ${extension.slug} cannot be given from here`);
      await provider.setRole(userId, role, contextOf(extension, services, environment));
      return true;
    }
  }
  return false;
}

/** The first user an auth provider of any installed extension recognises. */
export async function userOf(...request: Parameters<typeof signedInOf>): Promise<AuthUser | null> {
  return (await signedInOf(...request))?.user ?? null;
}

/** The user as the application knows them: with the role it gave, never one the extension says. */
export async function checked(signedIn: SignedIn, check: PersonCheck | undefined) {
  if (!check) return { user: signedIn.user };
  const person = await check(signedIn);
  if ("refused" in person) return person;
  return { user: { ...signedIn.user, roles: person.role === null ? [] : [person.role] } };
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
  /** Asked for each user, when the application has a table of the people. */
  check?: PersonCheck,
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
    const signedIn = await signedInOf(request, all, services, environment);
    if (!signedIn) return refused(401, "This route needs a user who is signed in");
    const person = await checked(signedIn, check);
    if ("refused" in person) return refused(person.refused.status, person.refused.message);
    user = person.user;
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

/** Why a node of a workflow cannot run: not installed in this application, or a wrong input. */
export class NodeError extends Error {}

/**
 * Runs the node `name` of `extension` in a step of a workflow: its input checked by its schema,
 * its output too when it declares one, so that the journal keeps what the step says it gives.
 */
export async function runNode(
  extensions: readonly InstalledExtension[],
  extension: string,
  name: string,
  input: unknown,
  services: Record<string, unknown>,
  environment: Record<string, string | undefined> = process.env,
): Promise<unknown> {
  const installed = extensions.find((each) => each.slug === extension);
  const node = installed?.nodes?.[name];
  if (!installed || !node) {
    throw new NodeError(`No node ${name} of ${extension} in this application: install it again`);
  }
  const read = node.input.safeParse(input);
  if (!read.success) {
    const issues = read.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`);
    throw new NodeError(`The input of ${extension} ${name} is not valid: ${issues.join("; ")}`);
  }
  // The input its own schema read: what its `run` takes.
  const run = node.run as (input: unknown, context: ExtensionContext) => unknown;
  const output = await run(read.data, contextOf(installed, services, environment));
  return node.output ? node.output.parse(output) : output;
}

/**
 * The services lent to the nodes: a workflow calls a node outside a request, so the module of the
 * extensions lends them here as it starts, as it does to the routes.
 */
let lent: Record<string, unknown> = {};

export function lendToNodes(services: Record<string, unknown>) {
  lent = services;
}

/** What `src/extensions.ts` of an app exports to its workflows: its nodes, by extension and name. */
export function nodeRunner(extensions: readonly InstalledExtension[]) {
  return (extension: string, name: string, input: unknown) =>
    runNode(extensions, extension, name, input, lent);
}

/** The type of a node, from what its `defineNode` says: its input, and `unknown` with no output. */
export type NodeCall<N> = N extends { input: infer I extends z.ZodType; output?: infer O }
  ? (
      input: z.input<I>,
    ) => Promise<NonNullable<O> extends z.ZodType ? z.output<NonNullable<O>> : unknown>
  : never;

/**
 * The nodes of one extension as functions, which `src/extensions.ts` of an app exports under the
 * name of the extension (ADR 0068): `BasicAuth.hashPassword({ password })`. Each runs as
 * `runExtensionNode` does; `nodes` is typed by the nodes themselves.
 */
export function nodeCalls<const N extends Record<string, ExtensionNode>>(
  extensions: readonly InstalledExtension[],
  extension: string,
  nodes: N,
): { readonly [K in keyof N]: NodeCall<N[K]> } {
  const installed = extensions.find((each) => each.slug === extension);
  const calls = Object.entries(nodes).map(([name, node]) => {
    const slug = Object.entries(installed?.nodes ?? {}).find(([, each]) => each === node)?.[0];
    return [
      name,
      (input: unknown) => runNode(extensions, extension, slug ?? name, input, lent),
    ] as const;
  });
  // Each entry is the call of the node of its key: what `NodeCall` says of it.
  return Object.fromEntries(calls) as { readonly [K in keyof N]: NodeCall<N[K]> };
}
