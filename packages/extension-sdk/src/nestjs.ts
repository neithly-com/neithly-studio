import type { IncomingMessage, ServerResponse } from "node:http";

import { type DynamicModule, type InjectionToken, Logger, type OnModuleInit } from "@nestjs/common";
import { HttpAdapterHost, ModuleRef } from "@nestjs/core";

import {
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
 * platform under it; `services` lends them providers of the app by their token.
 */

type Request = IncomingMessage & {
  body?: unknown;
  query?: unknown;
  params?: unknown;
  ip?: string;
  path?: string;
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
          for (const [name, value] of Object.entries(result.headers ?? {})) {
            adapter.setHeader(response, name, value);
          }
          adapter.reply(response, result.body ?? "", result.status);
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

export class ExtensionsModule {
  static forRoot(
    extensions: readonly InstalledExtension[],
    options: { services?: Record<string, InjectionToken> } = {},
  ): DynamicModule {
    return {
      module: ExtensionsModule,
      global: true,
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
