import type { IncomingMessage, ServerResponse } from "node:http";

import {
  type CanActivate,
  type DynamicModule,
  type ExecutionContext,
  Inject,
  type InjectionToken,
  Logger,
  type MiddlewareConsumer,
  type NestModule,
  NotFoundException,
  type OnModuleInit,
} from "@nestjs/common";
import { APP_GUARD, HttpAdapterHost, ModuleRef } from "@nestjs/core";

import type { CreatedPerson, ExtensionRequest, RouteResult, SimulationRequest } from "./index";
import { openApiPathsOf } from "./openapi";
import {
  answerBefore,
  HookError,
  hooksAt,
  type InstalledExtension,
  isAdminPath,
  lendToNodes,
  type PersonCheck,
  type RawRequest,
  RateLimiter,
  routesToMount,
  runRoute,
  roleOf,
  roleRefOf,
  LENT,
  servicesMissing,
  lentServices,
  personCreated,
  simulate,
  simulatorsOf,
  setRoleOf,
  signedInOf,
  checked,
} from "./runtime";

export type { InstalledExtension, PersonCheck, RouteOverride, SignedIn } from "./runtime";
export { NodeError, nodeCalls, nodeRunner } from "./runtime";

/**
 * The extensions in a NestJS application (ADR 0051). The tool writes their list in
 * `src/extensions.ts` of the app and imports this module once in `app.module.ts`:
 *
 * ```ts
 * ExtensionsModule.forRoot(EXTENSIONS, { services: { db: DB } })
 * ```
 *
 * Their routes are mounted on the HTTP adapter of the app before its own "not found", whatever the
 * platform under it; `services` lends them providers of the app by their token. The modules of
 * their hooks at `nestjs.imports@1` (ADR 0076) are imported with it.
 */

type Request = IncomingMessage & {
  body?: unknown;
  query?: unknown;
  params?: unknown;
  ip?: string;
  path?: string;
  baseUrl?: string;
};

function headersOf(request: IncomingMessage) {
  return Object.fromEntries(
    Object.entries(request.headers).map(([name, value]) => [
      name,
      Array.isArray(value) ? value.join(", ") : value,
    ]),
  );
}

/**
 * What a request is, without what it carries. Its path is the one Express finds the route by, which
 * reads the address its own way (`ws://host/orders`, `/orders#a`): reading it here again could let a
 * hook judge another path than the one that answers. Nest mounts a middleware on the whole path, so
 * a part of it is in `baseUrl`. A slash at the end changes no route: it is left out.
 */
function requestOf(request: Request): ExtensionRequest {
  const path = `${request.baseUrl ?? ""}${request.path ?? (request.url ?? "/").split("?")[0]!}`;
  return {
    method: request.method ?? "GET",
    path: path.replace(/(?<=.)\/$/, ""),
    headers: headersOf(request),
    ip: request.ip ?? request.socket.remoteAddress,
  };
}

function rawOf(request: Request): RawRequest {
  return {
    ...requestOf(request),
    body: request.body,
    query: request.query ?? {},
    params: request.params ?? {},
  };
}

/** What the log keeps of an error of Postgres: names of the schema, never a value. */
const NAMES = ["code", "severity", "schema", "table", "column", "constraint", "routine"] as const;

/**
 * The error as the log keeps it, without the values of a query (an email, a hash, a whole row).
 * That of Drizzle carries them in its message: what Postgres said, under it, is logged in its
 * place. That of Postgres carries them in its `detail`, and, for a data exception (class 22),
 * quoted in its message. Its chain of causes is logged too, so it is read through, once each.
 */
function loggable(error: unknown, seen = new Set<Error>()): unknown {
  if (!(error instanceof Error)) return error;
  if (seen.has(error)) return undefined;
  seen.add(error);
  const { cause, params, code, severity } = error as Error & Record<string, unknown>;
  if (params !== undefined && cause instanceof Error) return loggable(cause, seen);
  const fromPostgres = typeof code === "string" && typeof severity === "string";
  const under = loggable(cause, seen);
  if (!fromPostgres && under === cause) return error;
  const message =
    fromPostgres && code.startsWith("22")
      ? error.message.replace(/"[\s\S]*"/, '"[redacted]"')
      : error.message;
  const copy = new Error(message, under === undefined ? {} : { cause: under });
  copy.name = error.name;
  const frames = (error.stack ?? "").split("\n").filter((line) => /^\s+at /.test(line));
  copy.stack = [`${error.name}: ${message}`, ...frames].join("\n");
  for (const name of NAMES) {
    const value = (error as Error & Record<string, unknown>)[name];
    if (typeof value === "string") {
      Object.assign(copy, { [name]: value });
    }
  }
  return copy;
}

/** Mounts the routes as the module starts, before the app answers anything. */
class ExtensionRoutes implements OnModuleInit {
  private readonly limiter = new RateLimiter();
  private readonly logger = new Logger("Extensions");
  private readonly hooked: boolean;
  private check: PersonCheck | undefined;

  constructor(
    private readonly extensions: readonly InstalledExtension[],
    private readonly tokens: Record<string, InjectionToken>,
    private readonly host: HttpAdapterHost,
    private readonly modules: ModuleRef,
  ) {
    this.hooked = hooksAt(extensions, "api.request@1").length > 0;
  }

  /** What the extensions lend to each other (`api.services@1`), made at the first read, by name. */
  private lent: Record<string, unknown> | undefined;

  /**
   * The providers of the app lent to the extensions, by name, and beside them what each extension
   * lends under its own name (`profiles`, `scope`): the one registry the extensions and the code of
   * the project read. The app's own come first: an extension cannot take the name of one.
   */
  services(): Record<string, unknown> {
    const own = Object.fromEntries(
      Object.entries(this.tokens).map(([name, token]) => [
        name,
        this.modules.get(token, { strict: false }),
      ]),
    );
    this.lent ??= lentServices(this.extensions, own);
    Object.defineProperty(own, LENT, { value: this.lent, enumerable: false });
    return own;
  }

  onModuleInit() {
    const adapter = this.host.httpAdapter;
    const services = this.services();
    lendToNodes(services);
    const missing = servicesMissing(this.extensions, this.lent ?? {});
    if (missing.length > 0) {
      throw new Error(
        `The application does not start: a service that another extension reads could not be built (${missing.join(", ")})`,
      );
    }
    for (const mounted of routesToMount(this.extensions)) {
      const method = mounted.route.method.toLowerCase() as
        | "get"
        | "post"
        | "put"
        | "patch"
        | "delete";
      adapter[method](mounted.path, async (request: Request, response: ServerResponse) => {
        try {
          if (this.hooked && isAdminPath(requestOf(request).path)) {
            const message = "This path is kept for the admin API";
            return this.reply(response, { status: 404, body: { message } });
          }
          const result = await runRoute(
            mounted,
            rawOf(request),
            this.extensions,
            services,
            this.limiter,
            process.env,
            this.check,
          );
          this.reply(response, result);
        } catch (error) {
          // A handler that throws answers a 500 that says nothing of its inside, as Nest does.
          // Through the logger of the app, so that the cause is in its log and at its level:
          // under the message of the error, which says why.
          const route = `${mounted.route.method} ${mounted.path} of ${mounted.extension.slug}`;
          const logged = loggable(error);
          this.logger.error(
            { err: logged, route },
            logged instanceof Error ? logged.message : `The route ${route} failed`,
          );
          adapter.reply(response, { message: "Internal server error" }, 500);
        }
      });
    }
  }

  private reply(response: ServerResponse, result: RouteResult) {
    const adapter = this.host.httpAdapter;
    for (const [name, value] of Object.entries(result.headers ?? {})) {
      adapter.setHeader(response, name, value);
    }
    adapter.reply(response, result.body ?? "", result.status);
  }

  /** What runs before each request: the hooks at `api.request@1`. */
  beforeRequests() {
    let services: Record<string, unknown> | undefined;
    return async (request: Request, response: ServerResponse, next: () => void) => {
      let result: RouteResult | undefined;
      try {
        services ??= this.services();
        result = await answerBefore(requestOf(request), this.extensions, services);
      } catch (error) {
        // That request fails, and the log names the extension: the route is not left unguarded.
        const extension = error instanceof HookError ? error.extension : undefined;
        const cause = loggable(error instanceof HookError ? error.cause : error);
        this.logger.error({ err: cause, extension }, (error as Error).message);
        result = { status: 500, body: { message: "Internal server error" } };
      }
      if (result) this.reply(response, result);
      else next();
    };
  }

  /**
   * The user the auth providers of the extensions recognise in a request, for the app's own routes:
   * none when the app refuses that person, as on the routes of the extensions.
   */
  async userOf(request: IncomingMessage) {
    const signedIn = await this.signedInOf(request);
    const person = signedIn && (await checked(signedIn, this.check));
    return person && "user" in person ? person.user : null;
  }

  /** Who the extensions recognise, and which one did, before the app is asked (`checkPeople`). */
  signedInOf(request: IncomingMessage) {
    return signedInOf(rawOf(request as Request), this.extensions, this.services());
  }

  /** The role a roles provider gives a person, or undefined when none is installed (ADR 0092). */
  roleOf(userId: string) {
    return roleOf(userId, this.extensions, this.services());
  }

  /** The role of a person by its id, and whether it passes every rule; undefined when no provider says. */
  roleRefOf(userId: string) {
    return roleRefOf(userId, this.extensions, this.services());
  }

  /** Gives a person a role through the roles provider: false when none is installed (ADR 0092). */
  setRoleOf(userId: string, role: string | null) {
    return setRoleOf(userId, role, this.extensions, this.services());
  }

  /** Tells the extensions the application has made a person; throws if one could not clear (ADR 0092). */
  personCreated(person: CreatedPerson) {
    return personCreated(person, this.extensions, this.services());
  }

  /** The extensions that answer a simulation (`api.simulation@1`), by key. */
  simulators() {
    return simulatorsOf(this.extensions);
  }

  /** What the simulation of one extension answers for a role, some profiles and a person. */
  simulate(slug: string, input: SimulationRequest) {
    return simulate(slug, input, this.extensions, this.services());
  }

  /**
   * The routes of the extensions as OpenAPI paths: the app merges them into its document, which
   * Nest writes from its controllers alone (`createOpenApiDocument`).
   */
  openApiPaths() {
    return openApiPathsOf(this.extensions);
  }

  /** From now on, the routes that ask for a user ask `check` too: the app gives it as it starts. */
  checkPeople(check: PersonCheck) {
    this.check = check;
  }
}

/**
 * The token of the service that tells the user of a request: `EXTENSION_USERS.userOf(request)`. A
 * symbol of the process, not of this file: the guard of the app (`user.guard.ts`) finds the service
 * by it without importing this package, which a project with no extension does not have.
 */
export const EXTENSION_USERS = Symbol.for("nocode.extension-users");

/**
 * The token of the services of the app lent to the extensions (`{ db }` and the like), for the Nest
 * module of an extension (`nestjs.imports@1`), which has no other way to reach them. Read as the
 * module needs them, not as it is made: the providers of the app do not exist yet at that point.
 */
export const EXTENSION_SERVICES = Symbol.for("nocode.extension-services");

/**
 * The hooks at `api.request@1` as one middleware. Nest registers the middleware of the modules before
 * it mounts any route, those of the extensions included (`onModuleInit`): it stands before them all.
 *
 * In a module of its own, which is not global: Nest registers the middleware of the global modules
 * first, so the one that logs the requests sees those a hook answers too.
 */
class RequestHooksModule implements NestModule {
  constructor(private readonly routes: ExtensionRoutes) {}

  configure(consumer: MiddlewareConsumer) {
    consumer.apply(this.routes.beforeRequests()).forRoutes("{*path}");
  }
}

/** The paths of a controller, as its decorator keeps them. */
const pathsOf = (controller: object) =>
  [Reflect.getMetadata("path", controller) as string | string[] | undefined].flat();

/**
 * The hooks leave out the admin API by its path, before the route is known. Another route that would
 * answer there (`/:tenant/v1/orders`, to `/admin/v1/orders`) would then run with no hook: it answers
 * a 404, as if it were not there.
 */
const adminOnly: CanActivate = {
  canActivate(context: ExecutionContext) {
    if (context.getType() !== "http") return true;
    const { method, path } = requestOf(context.switchToHttp().getRequest<Request>());
    const served = pathsOf(context.getClass()).some((each) =>
      isAdminPath(`/${(each ?? "").replace(/^\//, "")}`),
    );
    if (isAdminPath(path) && !served) throw new NotFoundException(`Cannot ${method} ${path}`);
    return true;
  },
};

/** The services of the app, looked up when they are read: the object stands for them before they exist. */
function lazyServices(routes: ExtensionRoutes): Record<string, unknown> {
  return new Proxy<Record<string, unknown>>(
    {},
    {
      // The registry the extensions lend each other rides on two hidden symbols: relayed, so a Nest
      // module that builds a context with these services reads what a block reads.
      get: (_target, name) =>
        typeof name === "string" || name === LENT
          ? (routes.services() as Record<string | symbol, unknown>)[name]
          : undefined,
      has: (_target, name) => typeof name === "string" && name in routes.services(),
      ownKeys: () => Object.keys(routes.services()),
      getOwnPropertyDescriptor: (_target, name) =>
        typeof name === "string" && name in routes.services()
          ? { enumerable: true, configurable: true, value: routes.services()[name] }
          : undefined,
    },
  );
}

export class ExtensionsModule {
  static forRoot(
    extensions: readonly InstalledExtension[],
    options: { services?: Record<string, InjectionToken> } = {},
  ): DynamicModule {
    const hooked = hooksAt(extensions, "api.request@1").length > 0;
    return {
      module: ExtensionsModule,
      global: true,
      imports: [
        ...hooksAt(extensions, "nestjs.imports@1").map(({ hook }) => hook.module),
        ...(hooked ? [RequestHooksModule] : []),
      ],
      providers: [
        ...(hooked ? [{ provide: APP_GUARD, useValue: adminOnly }] : []),
        {
          provide: EXTENSION_SERVICES,
          inject: [EXTENSION_USERS],
          useFactory: (routes: ExtensionRoutes) => lazyServices(routes),
        },
        {
          provide: EXTENSION_USERS,
          inject: [HttpAdapterHost, ModuleRef],
          useFactory: (host: HttpAdapterHost, modules: ModuleRef) =>
            new ExtensionRoutes(extensions, options.services ?? {}, host, modules),
        },
      ],
      exports: [EXTENSION_USERS, EXTENSION_SERVICES],
    };
  }
}

// As a decorator would: this package compiles without them.
Inject(EXTENSION_USERS)(RequestHooksModule, undefined, 0);
