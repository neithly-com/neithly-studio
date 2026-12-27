import type { NestExpressApplication } from "@nestjs/platform-express";
import { Logger } from "nestjs-pino";

/**
 * The largest body a request may carry: a commit sends its files whole, each up to the 2 MiB the
 * editor reads.
 */
export const MAX_BODY = "64mb";

/**
 * The most files one request may carry: a commit, the drafts of a branch, the files a tool writes.
 * A project's code grows with its applications (about 90 files each), so a count near a thousand
 * refused the starter of a project made with 11 applications. This only bounds a request: the body
 * above bounds its size.
 */
export const MAX_FILES = 20_000;

/** Application-level settings, shared by the server and the tests. */
export function configureApp(app: NestExpressApplication) {
  app.useLogger(app.get(Logger));
  app.useSecurityHeaders();
  app.enableCsrfProtection();
  app.useBodyParser("json", { limit: MAX_BODY });
  return app;
}
