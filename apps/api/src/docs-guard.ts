import type { IncomingMessage, ServerResponse } from "node:http";

import type { SessionReader } from "#src/accounts/signed-in.guard";

/** The paths Swagger serves, which the routes of Nest, and so its guard, never see. */
const DOCS = /^\/docs(-json|-yaml)?(\/|$)/i;

/**
 * Asks a session for the documentation of the tool's own API (`/docs`, `/docs-json`, `/docs-yaml`):
 * it lists every route, so it is not for whoever reaches the address, and not before the first
 * account either (ADR 0088). The console never reads it.
 */
export function docsGuard(sessions: Pick<SessionReader, "read">) {
  return (request: IncomingMessage, response: ServerResponse, next: (error?: unknown) => void) => {
    const path = (request.url ?? "/").split("?")[0] ?? "/";
    if (!DOCS.test(path)) {
      next();
      return;
    }
    sessions.read(request).then(
      (who) => {
        if (who === undefined || who === "none yet") {
          // The status of a route the guard closes: 401 says to sign in, and not that nothing is here.
          response.statusCode = 401;
          response.end();
          return;
        }
        next();
      },
      (error: unknown) => next(error),
    );
  };
}
