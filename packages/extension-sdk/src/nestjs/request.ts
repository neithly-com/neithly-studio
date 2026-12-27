import type { IncomingMessage } from "node:http";

import type { ExtensionRequest } from "../extension/context";
import type { RawRequest } from "../route/run-route";

export type Request = IncomingMessage & {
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
export function requestOf(request: Request): ExtensionRequest {
  const path = `${request.baseUrl ?? ""}${request.path ?? (request.url ?? "/").split("?")[0] ?? ""}`;
  return {
    method: request.method ?? "GET",
    path: path.replace(/(?<=.)\/$/, ""),
    headers: headersOf(request),
    ip: request.ip ?? request.socket.remoteAddress,
  };
}

/** The same, with what it carries, for the route that answers it. */
export function rawOf(request: Request): RawRequest {
  return {
    ...requestOf(request),
    body: request.body,
    query: request.query ?? {},
    params: request.params ?? {},
  };
}
