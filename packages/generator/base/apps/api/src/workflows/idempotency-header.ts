import { AsyncLocalStorage } from "node:async_hooks";
import { createHash } from "node:crypto";

import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  Logger,
  type NestInterceptor,
} from "@nestjs/common";
import type { OpenAPIObject } from "@nestjs/swagger";
import { Observable } from "rxjs";

/** The header a client sends to make a request safe to repeat. */
export const IDEMPOTENCY_KEY_HEADER = "Idempotency-Key";

/** Set on an answer that is the one of an earlier request with the same key. */
export const REPLAYED_HEADER = "Idempotent-Replayed";

/** What the interceptor reads of the request and sets on the answer: Express, as the app sees it. */
interface Req {
  headers: Record<string, string | string[] | undefined>;
  /** The signed-in user, put there by the guard of the route: guards run before interceptors. */
  currentUser?: { id: string };
}
interface Res {
  setHeader(name: string, value: string): unknown;
}

interface RequestKey {
  key: string;
  /** Who sends it: the same key of another sender is another key. */
  scope: string;
  response: Res;
  /** How many workflows the request ran: each one gets a key of its own. */
  calls: number;
}

const current = new AsyncLocalStorage<RequestKey | undefined>();

/**
 * Who sends a request, hashed: a key means something for one sender only. The person when they are
 * signed in, whatever the token of the day, so that a retry after signing in again finds the first
 * answer; the credentials it carries otherwise.
 */
function scopeOf({ headers, currentUser }: Req) {
  if (currentUser) {
    return createHash("sha256")
      .update(JSON.stringify({ user: currentUser.id }))
      .digest("hex");
  }
  const credentials = ["authorization", "x-api-key", "cookie"].map((name) => headers[name] ?? "");
  return createHash("sha256").update(JSON.stringify(credentials)).digest("hex");
}

/**
 * Keeps the key of the request for what the request runs, so that a route does not pass it by hand:
 * `Workflows.run` reads it. An interceptor runs once the body is read, and its store is entered
 * when the handler is subscribed to: the store follows the handler's asynchronous calls. (A
 * middleware, which runs before the body parser, loses it when the parser answers from the stream.)
 */
@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== "http") return next.handle();
    const http = context.switchToHttp();
    const request = http.getRequest<Req>();
    const header = request.headers[IDEMPOTENCY_KEY_HEADER.toLowerCase()];
    const key = Array.isArray(header) ? header[0] : header;
    if (key === undefined) return next.handle();
    const store: RequestKey = {
      key,
      scope: scopeOf(request),
      response: http.getResponse<Res>(),
      calls: 0,
    };
    return new Observable((subscriber) =>
      current.run(store, () => next.handle().subscribe(subscriber)),
    );
  }
}

/** The key of the request being served, and where to say that its answer is a replay. */
export function requestKey() {
  const found = current.getStore();
  if (!found) return undefined;
  // A request that runs two workflows has one key: the second gets a key of its own from it.
  const call = found.calls++;
  // Past 255 characters the derived key would be refused: a hash of it keeps it valid.
  const derived = `${found.key}:${call}`;
  return {
    idempotencyKey:
      call === 0
        ? found.key
        : derived.length <= 255
          ? derived
          : createHash("sha256").update(derived).digest("hex"),
    scope: found.scope,
    onReplay: () => void found.response.setHeader(REPLAYED_HEADER, "true"),
  };
}

const METHODS = ["get", "put", "post", "delete", "patch"] as const;

/**
 * Declares the header on the route of each workflow, so that the generated clients know it. A route
 * that does not run a workflow ignores the header, so only those the workflows describe get it.
 */
export function addIdempotencyHeader(
  document: OpenAPIObject,
  routes: Iterable<{ method: string; path: string } | undefined>,
) {
  for (const route of routes) {
    if (!route) continue;
    const method = route.method.toLowerCase();
    if (!METHODS.some((known) => known === method)) continue;
    // `/orders/:id` as OpenAPI writes it: `/orders/{id}`.
    const path = route.path.replaceAll(/:([A-Za-z_]\w*)/g, "{$1}");
    const operation = document.paths[path]?.[method as (typeof METHODS)[number]];
    if (!operation) {
      // The server takes the header anyway; the generated client would never send it.
      new Logger("OpenAPI").warn(
        `The route ${route.method} ${route.path} has no operation to declare the idempotency key on`,
      );
      continue;
    }
    if (operation.parameters?.some((p) => "name" in p && p.name === IDEMPOTENCY_KEY_HEADER)) {
      continue;
    }
    operation.parameters = [
      ...(operation.parameters ?? []),
      {
        name: IDEMPOTENCY_KEY_HEADER,
        in: "header",
        required: false,
        description:
          "Makes the request safe to repeat: the same key with the same data gives the answer of the first request and runs nothing again. If the server stops during a request, the next one with its key runs it again, unless a transaction block had committed: it is then refused with a 409, so that nothing is written twice. Outside of a transaction block, what was already done may be done twice. 1 to 255 printable characters, kept 24 hours.",
        schema: { type: "string", minLength: 1, maxLength: 255 },
      },
    ];
  }
  return document;
}
