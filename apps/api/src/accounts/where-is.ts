import type { IncomingMessage } from "node:http";

import { BadRequestException } from "@nestjs/common";

/**
 * Where the browser is, which is what a passkey is bound to (its relying party): the tool has no
 * address of its own to configure, it is reached at the one the request came to (its `Host`, which
 * `ALLOWED_HOSTS` already vets, and `X-Forwarded-Proto` that Caddy sets). A request from a page of another origin is refused: a
 * passkey made for a look-alike address is not the tool's.
 */
export function whereIs(request: Pick<IncomingMessage, "headers">) {
  const { headers } = request;
  const host = headers.host ?? "";
  const proto = headers["x-forwarded-proto"] === "https" ? "https" : "http";
  const origin = `${proto}://${host}`;
  if (host === "" || headers.origin !== origin) {
    throw new BadRequestException("Passkeys need the page of the tool: its origin did not match");
  }
  return { origin, id: new URL(origin).hostname };
}

/**
 * The address the browser reached the tool at, for a navigation that carries no `Origin` (a
 * redirect from another site, as GitHub's): the same two headers, `Host` vetted by
 * `ALLOWED_HOSTS` and `X-Forwarded-Proto`.
 */
export function addressOf(request: Pick<IncomingMessage, "headers">) {
  const { headers } = request;
  const host = headers.host ?? "";
  if (host === "") throw new BadRequestException("The request names no host");
  return `${headers["x-forwarded-proto"] === "https" ? "https" : "http"}://${host}`;
}
