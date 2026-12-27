import type { IncomingMessage, ServerResponse } from "node:http";

import { type InjectionToken, Logger, type OnModuleInit } from "@nestjs/common";
import { ApplicationConfig, type HttpAdapterHost, type ModuleRef } from "@nestjs/core";

import type { ExtensionRequest } from "../extension/context";
import { type InstalledExtension, LENT } from "../extension/installed";
import type { CreatedPerson, ShownPerson, SimulationRequest } from "../hook/define-hook";
import {
  answerBefore,
  HookError,
  hooksAt,
  isAdminPath,
  personCreated,
  simulate,
  simulatorsOf,
  unprefixed,
} from "../hook/run-hooks";
import { lendToNodes } from "../node/run-node";
import { actOn, extensionsOf } from "../person/run-person";
import { roleOf, roleRefOf, setRoleOf } from "../provider/roles";
import { lentServices, servicesMissing } from "../provider/services";
import { checked, type PersonCheck, signedInOf } from "../provider/sign-in";
import type { RouteResult } from "../route/define-route";
import { errorBody } from "../route/error";
import { openApiPathsOf } from "../route/openapi";
import { RateLimiter } from "../route/rate-limit";
import { type MountedRoute, routesToMount, runRoute } from "../route/run-route";
import { allowedIn, answersOf } from "../service/answers";
import { lendAnswers } from "../service/service";
import { knownPeople, refusedBy } from "./known-people";
import { loggable } from "./loggable";
import { behindProject, handlerOf, prefixed } from "./project-rules";
import { rawOf, type Request, requestOf } from "./request";

/** Mounts the routes as the module starts, before the app answers anything. */
export class ExtensionRoutes implements OnModuleInit {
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
    // As it is made, not as it starts: another module may send an e-mail in its own `onModuleInit`.
    lendAnswers(
      answersOf(extensions, () => this.services()),
      allowedIn(extensions),
    );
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
    const mountedRoutes = routesToMount(this.extensions);
    const config = this.config();
    // A guard or an interceptor scoped to the request is built for each request, by Nest: it cannot
    // stand before routes mounted outside its router. Said at the start, not left to let them through.
    const perRequest = [
      ...config.getGlobalRequestGuards(),
      ...config.getGlobalRequestInterceptors(),
    ].map((wrapper) => wrapper.name ?? "a provider");
    if (mountedRoutes.length > 0 && perRequest.length > 0) {
      throw new Error(
        `The application does not start: ${perRequest.join(", ")} is scoped to the request (Scope.REQUEST) and cannot stand before the routes of the extensions. Make it a singleton guard or interceptor, or remove the extensions that have routes`,
      );
    }
    for (const mounted of mountedRoutes) {
      const address = this.addressOf(mounted);
      const handler = handlerOf({
        extension: mounted.extension.slug,
        method: mounted.route.method,
        path: address,
        access: mounted.access,
      });
      const method = mounted.route.method.toLowerCase() as
        | "get"
        | "post"
        | "put"
        | "patch"
        | "delete";
      adapter[method](address, async (request: Request, response: ServerResponse) => {
        try {
          if (this.hooked && this.isAdmin(requestOf(request).path)) {
            const message = "This path is kept for the admin API";
            return this.reply(response, {
              status: 404,
              body: errorBody(404, message, "not_found"),
            });
          }
          const result = await behindProject(this.config(), request, response, handler, () =>
            runRoute(
              mounted,
              rawOf(request),
              this.extensions,
              services,
              this.limiter,
              process.env,
              this.personCheck(),
            ),
          );
          this.reply(response, result);
        } catch (error) {
          // A handler that throws answers a 500 that says nothing of its inside, as Nest does.
          // Through the logger of the app, so that the cause is in its log and at its level:
          // under the message of the error, which says why.
          const route = `${mounted.route.method} ${address} of ${mounted.extension.slug}`;
          const logged = loggable(error);
          this.logger.error(
            { err: logged, route },
            logged instanceof Error ? logged.message : `The route ${route} failed`,
          );
          adapter.reply(response, errorBody(500, "Internal server error", "internal_error"), 500);
        }
      });
    }
  }

  /** The guards, interceptors and prefix the project gave to Nest, which the adapter does not apply. */
  private config() {
    return this.modules.get(ApplicationConfig, { strict: false });
  }

  /** Whether a path is one of the admin API, which the project may serve under its prefix. */
  isAdmin(path: string) {
    return isAdminPath(unprefixed(path, this.config().getGlobalPrefix()));
  }

  /**
   * The path of a request as the project names it: without its global prefix, unless the project
   * leaves that address, or its health, out of the prefix.
   */
  private projectPath({ method, path }: ExtensionRequest) {
    const config = this.config();
    const bare = unprefixed(path, config.getGlobalPrefix());
    const isLeftOut = (each: string) => prefixed(config, method, each) === each;
    return isLeftOut(path) || (/^\/health$/i.test(bare) && isLeftOut("/health")) ? path : bare;
  }

  /** Where a route answers: under the global prefix of the project, as a controller of it does. */
  private addressOf(mounted: MountedRoute) {
    return prefixed(this.config(), mounted.route.method, mounted.path);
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
        const asked = requestOf(request);
        result = await answerBefore(
          asked,
          this.extensions,
          services,
          process.env,
          this.projectPath(asked),
        );
      } catch (error) {
        // That request fails, and the log names the extension: the route is not left unguarded.
        const extension = error instanceof HookError ? error.extension : undefined;
        const cause = loggable(error instanceof HookError ? error.cause : error);
        this.logger.error({ err: cause, extension }, (error as Error).message);
        result = {
          status: 500,
          body: errorBody(500, "Internal server error", "internal_error"),
        };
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
    const signedIn = await this.recognised(request);
    const person = signedIn && (await checked(signedIn, this.personCheck()));
    return person && "user" in person ? person.user : null;
  }

  /** Who the extensions recognise, and which one did, before anyone is asked whether to let them in. */
  recognised(request: IncomingMessage) {
    return signedInOf(rawOf(request as Request), this.extensions, this.services());
  }

  /**
   * The same, no one when the table of type Users refuses them: a guard made before the types asks
   * for this, and would let them in.
   */
  async signedInOf(request: IncomingMessage) {
    const signedIn = await this.recognised(request);
    const known = this.people();
    return signedIn && known && (await refusedBy(known, signedIn)) ? null : signedIn;
  }

  /**
   * The people of the table of type Users, for the guard of the app: none when no table has the type.
   * `own` tells a table of the project from `auth_users`, where a caller has a row at their first call.
   */
  people() {
    return knownPeople(() => this.services().db);
  }

  /**
   * What a route that asks for a user checks of them: the table of type Users first, then what the app
   * asks. An app with no guard for its users, or one made before the types, lets no one in that the
   * table refuses.
   */
  private personCheck(): PersonCheck | undefined {
    const known = this.people();
    if (!known) return this.check;
    return async (signedIn) => {
      const refused = await refusedBy(known, signedIn);
      if (refused) return { refused };
      if (this.check) return this.check(signedIn);
      return { role: (await this.roleOf(signedIn.user.id)) ?? null };
    };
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

  /** What the extensions know of a person, and what each can do for them (ADR 0100). */
  extensionsOf(person: ShownPerson) {
    return extensionsOf(person, this.extensions, this.services(), (message, error) =>
      this.logger.error({ err: loggable(error) }, message),
    );
  }

  /** Runs an action of an extension on a person: `undefined` for no such action or person. */
  actOn(id: string, asked: { extension: string; action: string }) {
    return actOn(id, asked, this.extensions, this.services());
  }

  /**
   * The routes of the extensions as OpenAPI paths: the app merges them into its document, which
   * Nest writes from its controllers alone (`createOpenApiDocument`).
   */
  openApiPaths() {
    return openApiPathsOf(this.extensions, (mounted) => this.addressOf(mounted));
  }

  /** From now on, the routes that ask for a user ask `check` too: the app gives it as it starts. */
  checkPeople(check: PersonCheck) {
    this.check = check;
  }
}
