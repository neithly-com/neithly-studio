import type { CallHandler, ExecutionContext } from "@nestjs/common";
import { firstValueFrom, map, of } from "rxjs";
import { describe, expect, it } from "vitest";

import { IdempotencyInterceptor, requestKey } from "#src/workflows/idempotency-header";

/** The keys a request that runs three workflows hands out, for the key it carries. */
async function keysOf(key: string) {
  const context = {
    getType: () => "http",
    switchToHttp: () => ({
      getRequest: () => ({ headers: { "idempotency-key": key } }),
      getResponse: () => ({ setHeader: () => undefined }),
    }),
  } as unknown as ExecutionContext;
  const handler: CallHandler = {
    handle: () => of(null).pipe(map(() => [requestKey(), requestKey(), requestKey()])),
  };
  const found = await firstValueFrom(new IdempotencyInterceptor().intercept(context, handler));
  return (found as ReturnType<typeof requestKey>[]).map((each) => each?.idempotencyKey);
}

describe("the key of a request that runs several workflows", () => {
  it("keeps the key for the first and numbers the next ones", async () => {
    expect(await keysOf("order-1")).toEqual(["order-1", "order-1:1", "order-1:2"]);
  });

  it("stays a valid key, of 255 characters at most, past the limit (B)", async () => {
    const key = "k".repeat(255);
    const keys = await keysOf(key);
    expect(keys[0]).toBe(key);
    expect(keys[1]).toMatch(/^[0-9a-f]{64}$/);
    expect(keys[2]).toMatch(/^[0-9a-f]{64}$/);
    expect(keys[1]).not.toBe(keys[2]);
    // The same request again gets the same keys: a retry replays each workflow.
    expect(await keysOf(key)).toEqual(keys);
  });

  it("belongs to the person who is signed in, whatever their token of the day (S)", async () => {
    const scope = async (currentUser: { id: string } | undefined, authorization: string) => {
      const context = {
        getType: () => "http",
        switchToHttp: () => ({
          getRequest: () => ({ headers: { "idempotency-key": "k", authorization }, currentUser }),
          getResponse: () => ({ setHeader: () => undefined }),
        }),
      } as unknown as ExecutionContext;
      const handler: CallHandler = { handle: () => of(null).pipe(map(() => requestKey()?.scope)) };
      return firstValueFrom(new IdempotencyInterceptor().intercept(context, handler));
    };
    const ada = await scope({ id: "ada" }, "Bearer monday");
    expect(await scope({ id: "ada" }, "Bearer tuesday")).toBe(ada);
    expect(await scope({ id: "bob" }, "Bearer monday")).not.toBe(ada);
    expect(await scope(undefined, "Bearer monday")).not.toBe(ada);
  });

  it("has no key outside a request that carries one", () => {
    expect(requestKey()).toBeUndefined();
  });
});
