import type { IncomingMessage, ServerResponse } from "node:http";

import type { INestApplication, NestApplicationOptions } from "@nestjs/common";
import { ModulesContainer } from "@nestjs/core";
import { DocumentBuilder, type OpenAPIObject, SwaggerModule } from "@nestjs/swagger";
import { Logger } from "nestjs-pino";
import { z } from "zod";
import { createSchema } from "zod-openapi";

// piece:engine
import { RUN_ACTIONS } from "#src/admin/actions.controller";
// end piece:engine
import { holdsAdminKey } from "#src/admin/admin.guard";
// piece:database
import { DATA_WRITES } from "#src/admin/data/data.controller";
// end piece:database
import { localCors } from "#src/admin/process/local";
import { recordRequests } from "#src/admin/process/metrics";
// piece:engine
import { TEST_WRITES } from "#src/admin/test-mode/test.controller";
// end piece:engine
import { BodyErrorInterceptor, deferBodyErrors } from "#src/body-errors";
import { type ApiEnv, docsOpen, ENV } from "#src/env";
import { addErrorResponses } from "#src/error-responses";
// piece:engine
import { addIdempotencyHeader } from "#src/workflows/idempotency-header";
import { countStoppedCalls } from "#src/workflows/stopped-calls";
import { routesOfModules } from "#src/workflows/workflows.module";
// end piece:engine

/**
 * How the server and the tests create the app. Literal segments before parameters, whatever the
 * order of the controllers and their methods: Express would give `/orders/latest` to the route
 * `/orders/:id` written before it, and `/health` to a workflow on `/:slug`.
 */
export const APP_OPTIONS = {
  bufferLogs: true,
  routeResolutionStrategy: "specificity",
} satisfies NestApplicationOptions;

/** Application-level settings, shared by the server and the tests. */
export function configureApp(app: INestApplication) {
  // What a schema refuses is said in English, as what the database refuses is
  // (database-errors.ts): the caller reads both, in one language whatever the project's. A message
  // given to a rule of a schema stays as written. A field left out is said to be required, not
  // that `undefined` was received (#458).
  z.config({
    ...z.locales.en(),
    customError: (issue) =>
      issue.code === "invalid_type" && issue.input === undefined ? "Required" : undefined,
  });
  app.useLogger(app.get(Logger));
  // Nest keeps the logs of an HTTP app back until it listens; server.ts migrates before, and a
  // failed migration stopped the API without a word: Dev showed only its exit code (test of
  // 2026-12-14, J33). Nest's own lines of the start, kept back for this logger, are written now.
  app.flushLogs();
  // Behind a proxy of this machine or of its private network, the caller is the one the proxy
  // names: else every visitor shares one address, and one rate limit. A caller that reaches the
  // app from a public address is taken for itself, whatever it claims.
  app.getHttpAdapter().getInstance().set("trust proxy", "loopback, linklocal, uniquelocal");
  const development = app.get<ApiEnv>(ENV).NODE_ENV !== "production";
  // Before every other rule: the console of the platform reads Local from a browser.
  if (development) app.use(localCors);
  // Each request counted by its route as it ends: what the admin API says of the performance of
  // the app (revision 9).
  app.use(recordRequests());
  app.useSecurityHeaders();
  // piece:engine
  // A call of a route refused before its workflow is one of its calls all the same.
  app.use(countStoppedCalls(app));
  // end piece:engine
  // In development, the test mode, the data and the actions of the console write from its own
  // site, behind the key.
  // piece:engine
  app.enableCsrfProtection(
    development ? { exclude: [...TEST_WRITES, ...DATA_WRITES, ...RUN_ACTIONS] } : {},
  );
  // end piece:engine
  // piece:!engine
  // piece:database
  app.enableCsrfProtection(development ? { exclude: [...DATA_WRITES] } : {});
  // end piece:database
  // piece:!database
  app.enableCsrfProtection({});
  // end piece:!database
  // end piece:!engine
  // After the middleware above, where Nest would put its own parsers.
  deferBodyErrors(app);
  app.useGlobalInterceptors(new BodyErrorInterceptor());
  return app;
}

export function createOpenApiDocument(app: INestApplication) {
  // A bearer token: the key of the admin API, or what a signed-in user got (`@ForUser()`).
  const config = new DocumentBuilder()
    .setTitle("API")
    .setVersion("1.0.0")
    .addBearerAuth()
    // The routes marked `access: key`, which `@ForKey()` names here.
    .addApiKey({ type: "apiKey", name: "x-api-key", in: "header" }, "api-key")
    .build();
  const document = SwaggerModule.createDocument(app, config, {
    // Method names are unique across controllers and name the generated client functions.
    operationIdFactory: (_controllerKey, methodKey) => methodKey,
    // Nest writes OpenAPI 3.0 documents; zod-openapi defaults to 3.1, whose
    // exclusiveMinimum (from .positive()) is a number where 3.0 expects a boolean.
    standardSchemaConverter: (schema, { schemaType }) =>
      createSchema(schema as z.ZodType, { io: schemaType, openapiVersion: "3.0.0" }),
  });
  addExtensionRoutes(app, document);
  // piece:engine
  // The routes that run a workflow take an idempotency key.
  addIdempotencyHeader(document, routesOfModules(app.get(ModulesContainer, { strict: false })));
  // end piece:engine
  return addErrorResponses(document);
}

/**
 * The service of the extensions, by its name: the package is in the project only once an extension
 * is installed, so nothing is imported from it (as `user.guard.ts` does).
 */
const EXTENSION_USERS = Symbol.for("nocode.extension-users");

/**
 * The routes of the extensions are mounted on the HTTP adapter, so no controller names them and
 * Nest leaves them out of its document: the service of the extensions lists them, for the console.
 * A project made before that service could list them has none to add.
 *
 * Found among the providers of the modules, never by `app.get(token)`: an app made by
 * `NestFactory.create` answers a token it does not know by logging it and exiting the process, with
 * no exception to catch, and a project with no extension has no such provider.
 */
function addExtensionRoutes(
  app: INestApplication,
  document: ReturnType<typeof SwaggerModule.createDocument>,
) {
  for (const module of app.get(ModulesContainer, { strict: false }).values()) {
    const extensions = module.providers.get(EXTENSION_USERS)?.instance as
      | { openApiPaths?: () => OpenAPIObject["paths"] }
      | undefined;
    for (const [path, item] of Object.entries(extensions?.openApiPaths?.() ?? {})) {
      // A path a controller has already keeps its own methods, which answer first.
      document.paths[path] = { ...item, ...document.paths[path] };
    }
  }
}

/**
 * The documentation and what its page loads: /swagger, /swagger/…, /swagger-json and
 * /swagger-yaml, and /docs… that it served before (redirected for one version).
 */
// Express routes without regard to the case: `/SWAGGER-JSON` reaches the same page as `/swagger-json`,
// so each guard of a path ignores it too.
const DOCS_PATH = /^\/(swagger|docs)(-json|-yaml)?(\/|$)/i;
const OLD_DOCS_PATH = /^\/docs(?=(-json|-yaml)?([/?]|$))/i;

/**
 * Serves the documentation at /swagger. In production it answers the admin key alone, unless API_DOCS
 * opened it: the page, the JSON and the YAML list every route of the API, which a stranger need
 * not read. Closed, it answers as a path Nest does not know, so that nothing says it exists. The
 * platform reads the routes of an environment there with its key, as it calls the admin API.
 */
export function serveDocs(app: INestApplication) {
  const env = app.get<ApiEnv>(ENV);
  if (!docsOpen(env)) {
    app.use((request: IncomingMessage, response: ServerResponse, next: () => void) => {
      const path = (request.url ?? "/").split("?")[0] ?? "/";
      if (
        !DOCS_PATH.test(path) ||
        holdsAdminKey(env.ADMIN_API_KEY, request.headers.authorization)
      ) {
        next();
        return;
      }
      response.statusCode = 404;
      response.setHeader("Content-Type", "application/json; charset=utf-8");
      response.end(
        JSON.stringify({
          message: `Cannot ${request.method} ${request.url}`,
          error: "Not Found",
          statusCode: 404,
        }),
      );
    });
  }
  // The address it had before: a link kept, or a tool that still reads it, goes to the new one. The
  // closed API answered above, so that it is no clue either. Lifted in a later version.
  app.use((request: IncomingMessage, response: ServerResponse, next: () => void) => {
    const url = request.url ?? "/";
    if (request.method !== "GET" || !OLD_DOCS_PATH.test(url)) {
      next();
      return;
    }
    response.statusCode = 308;
    response.setHeader("Location", url.replace(OLD_DOCS_PATH, "/swagger"));
    response.end();
  });
  SwaggerModule.setup("swagger", app, createOpenApiDocument(app));
}
