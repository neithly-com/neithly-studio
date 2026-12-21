import { AsyncLocalStorage } from "node:async_hooks";

import type { OpenAPIObject } from "@nestjs/swagger";

import type { WorkflowCatalog } from "#src/workflows/workflows.module";

/** The header a client sends to make a request safe to repeat (ADR 0060). */
export const IDEMPOTENCY_KEY_HEADER = "Idempotency-Key";

/** Set on an answer that is the one of an earlier request with the same key. */
export const REPLAYED_HEADER = "Idempotent-Replayed";

/** What the middleware needs of Express: the package is the platform's, not a dependency here. */
interface Req {
  header(name: string): string | undefined;
}
interface Res {
  setHeader(name: string, value: string): unknown;
}

interface RequestKey {
  key: string;
  response: Res;
}

const current = new AsyncLocalStorage<RequestKey | undefined>();

/**
 * Keeps the key of the request for what the request runs, so that a route does not pass it by hand:
 * `Workflows.run` reads it. A middleware, not an interceptor: the rest of the request is `next()`,
 * and the store follows its asynchronous calls whatever the framework does with them.
 */
export function idempotencyHeader() {
  return (request: Req, response: Res, next: () => void) => {
    const key = request.header(IDEMPOTENCY_KEY_HEADER);
    current.run(key === undefined ? undefined : { key, response }, next);
  };
}

/** The key of the request being served, and where to say that its answer is a replay. */
export function requestKey() {
  const found = current.getStore();
  return (
    found && {
      idempotencyKey: found.key,
      onReplay: () => void found.response.setHeader(REPLAYED_HEADER, "true"),
    }
  );
}

const METHODS = ["get", "put", "post", "delete", "patch"] as const;

/**
 * Declares the header on the route of each workflow, so that the generated clients know it. A route
 * that does not run a workflow ignores the header, so only those the workflows describe get it.
 */
export function addIdempotencyHeader(document: OpenAPIObject, catalog: WorkflowCatalog) {
  for (const description of catalog.descriptions.values()) {
    const { route } = description;
    if (!route) continue;
    const method = route.method.toLowerCase();
    if (!METHODS.some((known) => known === method)) continue;
    // `/orders/:id` as OpenAPI writes it: `/orders/{id}`.
    const path = route.path.replaceAll(/:([A-Za-z_]\w*)/g, "{$1}");
    const operation = document.paths[path]?.[method as (typeof METHODS)[number]];
    if (!operation) continue;
    operation.parameters = [
      ...(operation.parameters ?? []),
      {
        name: IDEMPOTENCY_KEY_HEADER,
        in: "header",
        required: false,
        description:
          "Makes the request safe to repeat: the same key with the same data gives the answer of the first request and runs nothing again. 1 to 255 printable characters, kept 24 hours.",
        schema: { type: "string", minLength: 1, maxLength: 255 },
      },
    ];
  }
  return document;
}
