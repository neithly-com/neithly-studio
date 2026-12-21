import type { IncomingMessage } from "node:http";

import {} from "@nestjs/common";

import { refuse } from "#src/refusals";

/**
 * Where the browser is, which is what a passkey is bound to (its relying party): the tool has no
 * address of its own to configure, it is reached at the one the request came to (its `Host`, which
 * `ALLOWED_HOSTS` already vets, and the `Origin` the browser sends). A request from a page of
 * another origin is refused: a passkey made for a look-alike address is not the tool's.
 */
export function whereIs(request: Pick<IncomingMessage, "headers">) {
  const { headers } = request;
  const host = headers.host ?? "";
  const origin = originOf(headers.origin, host);
  if (host === "" || origin === undefined) {
    throw refuse.badRequest(
      "origin_mismatch",
      "Passkeys need the page of the tool: its origin did not match",
    );
  }
  return { origin, id: new URL(origin).hostname };
}

/**
 * The `Origin` the browser sent, when it is the page of this host over http or https. The scheme
 * is the browser's own, not `X-Forwarded-Proto`: behind a proxy that ends TLS (a tunnel, a load
 * balancer) Caddy only sees http, and a check on that scheme refused every passkey made over
 * https. The host is what a look-alike page cannot share, and the passkey is bound to it.
 */
function originOf(origin: string | undefined, host: string) {
  if (origin === undefined || host === "") return undefined;
  for (const scheme of ["https", "http"]) {
    if (origin === `${scheme}://${host}`) return origin;
  }
  return undefined;
}

/**
 * The address the browser reached the tool at, for a navigation that carries no `Origin` (a
 * redirect from another site, as GitHub's): the same two headers, `Host` vetted by
 * `ALLOWED_HOSTS` and `X-Forwarded-Proto`.
 */
export function addressOf(request: Pick<IncomingMessage, "headers">) {
  const { headers } = request;
  const host = headers.host ?? "";
  if (host === "") throw refuse.badRequest("no_host", "The request names no host");
  return `${headers["x-forwarded-proto"] === "https" ? "https" : "http"}://${host}`;
}
