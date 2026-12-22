import type { IncomingMessage, ServerResponse } from "node:http";

import {
  type DynamicModule,
  Inject,
  type InjectionToken,
  Logger,
  type MiddlewareConsumer,
  type NestModule,
  type OnModuleInit,
} from "@nestjs/common";
import { HttpAdapterHost, ModuleRef } from "@nestjs/core";

import type { RouteResult } from "./index";
import {
  answerBefore,
  HookError,
  hooksAt,
  type InstalledExtension,
  lendToNodes,
  type PersonCheck,
  type RawRequest,
  RateLimiter,
  routesToMount,
  runRoute,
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
  originalUrl?: string;
};

function headersOf(request: IncomingMessage) {
  return Object.fromEntries(
    Object.entries(request.headers).map(([name, value]) => [
      name,
      Array.isArray(value) ? value.join(", ") : value,
    ]),
  );
}

function rawOf(request: Request): RawRequest {
  return {
    method: request.method ?? "GET",
    path: request.path ?? (request.url ?? "/").split("?")[0]!,
    headers: headersOf(request),
    ip: request.ip ?? request.socket.remoteAddress,
    body: request.body,
    query: request.query ?? {},
    params: request.params ?? {},
  };
}

/**
 * The path of a request in a middleware, whose `path` starts where Nest mounted it: from the whole
 * address, which a client may also send with its host.
 */
const wholePath = (request: Request) =>
  (request.originalUrl ?? request.url ?? "/")
    .replace(/^https?:\/\/[^/?]*/i, "")
    .split("?")[0]!
    .replace(/^(?!\/)/, "/");

/**
 * The error as the log keeps it. That of a query carries the statement and its values (an email, a
 * hash) in its message: what Postgres said, under it, is logged in its place.
 */
function loggable(error: unknown) {
  const { cause, params } = error as { cause?: unknown; params?: unknown };
  return (params !== undefined && cause instanceof Error ? cause : error) as Error;
}

/** Mounts the routes as the module starts, before the app answers anything. */
class ExtensionRoutes implements OnModuleInit {
  private readonly limiter = new RateLimiter();
  private readonly logger = new Logger("Extensions");
  private check: PersonCheck | undefined;

  constructor(
    private readonly extensions: readonly InstalledExtension[],
    private readonly tokens: Record<string, InjectionToken>,
    private readonly host: HttpAdapterHost,
    private readonly modules: ModuleRef,
  ) {}

  /** The providers of the app lent to the extensions, by name. */
  services(): Record<string, unknown> {
    return Object.fromEntries(
      Object.entries(this.tokens).map(([name, token]) => [
        name,
        this.modules.get(token, { strict: false }),
      ]),
    );
  }

  onModuleInit() {
    const adapter = this.host.httpAdapter;
    const services = this.services();
    lendToNodes(services);
    for (const mounted of routesToMount(this.extensions)) {
      const method = mounted.route.method.toLowerCase() as
        | "get"
        | "post"
        | "put"
        | "patch"
        | "delete";
      adapter[method](mounted.path, async (request: Request, response: ServerResponse) => {
        try {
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
          this.logger.error(
            { err: loggable(error), route },
            error instanceof Error ? loggable(error).message : `The route ${route} failed`,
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

  /** What runs before each request: the hooks at `api.request@1`, none when no extension has one. */
  beforeRequests() {
    if (hooksAt(this.extensions, "api.request@1").length === 0) return undefined;
    let services: Record<string, unknown> | undefined;
    return async (request: Request, response: ServerResponse, next: () => void) => {
      let result: RouteResult | undefined;
      try {
        services ??= this.services();
        const seen = { ...rawOf(request), path: wholePath(request) };
        result = await answerBefore(seen, this.extensions, services);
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

export class ExtensionsModule implements NestModule {
  constructor(private readonly routes: ExtensionRoutes) {}

  /**
   * Nest registers the middleware of the modules before it mounts any route, those of the
   * extensions included (`onModuleInit`): one that answers stands before them all.
   */
  configure(consumer: MiddlewareConsumer) {
    const before = this.routes.beforeRequests();
    if (before) consumer.apply(before).forRoutes("{*path}");
  }

  static forRoot(
    extensions: readonly InstalledExtension[],
    options: { services?: Record<string, InjectionToken> } = {},
  ): DynamicModule {
    return {
      module: ExtensionsModule,
      global: true,
      imports: hooksAt(extensions, "nestjs.imports@1").map(({ hook }) => hook.module),
      providers: [
        {
          provide: EXTENSION_USERS,
          inject: [HttpAdapterHost, ModuleRef],
          useFactory: (host: HttpAdapterHost, modules: ModuleRef) =>
            new ExtensionRoutes(extensions, options.services ?? {}, host, modules),
        },
      ],
      exports: [EXTENSION_USERS],
    };
  }
}

// As a decorator would: this package compiles without them.
Inject(EXTENSION_USERS)(ExtensionsModule, undefined, 0);
