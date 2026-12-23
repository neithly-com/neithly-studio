import { type ArgumentsHost, BadRequestException } from "@nestjs/common";
import { describe, expect, it, vi } from "vitest";

import { DatabaseDownFilter, isDatabaseDown } from "#src/database-down";

/** What Drizzle throws around the driver's error. */
function drizzle(cause: object) {
  const error = new Error("Failed query", { cause });
  error.name = "DrizzleQueryError";
  return error;
}

/** What `pg` raises itself, with its place in the stack. */
function fromPg(message: string) {
  const error = new Error(message);
  error.stack = `Error: ${message}\n    at Pool.connect (/app/node_modules/.pnpm/pg-pool@3.0.0/node_modules/pg-pool/index.js:1:1)`;
  return error;
}

describe("isDatabaseDown", () => {
  it.each([
    ["a refused connection under Drizzle", drizzle({ code: "ECONNREFUSED" })],
    ["a server that shuts down", { code: "57P01" }],
    ["a pool that timed out", fromPg("timeout exceeded when trying to connect")],
    ["a connection lost mid-query", fromPg("Connection terminated unexpectedly")],
    [
      "both addresses of a host",
      Object.assign(drizzle({}), { errors: [{ code: "ECONNREFUSED" }] }),
    ],
  ])("says yes of %s", (_name, error) => {
    expect(isDatabaseDown(error)).toBe(true);
  });

  it.each([
    ["a unique violation", new Error("Failed query", { cause: { code: "23505" } })],
    [
      "a refused connection to another client (Valkey, an executor)",
      Object.assign(new Error("connect ECONNREFUSED 127.0.0.1:6379"), { code: "ECONNREFUSED" }),
    ],
    ["a message alone, from no Postgres client", new Error("Connection terminated unexpectedly")],
    ["a plain defect", new TypeError("x is undefined")],
    ["nothing", undefined],
  ])("says no of %s", (_name, error) => {
    expect(isDatabaseDown(error)).toBe(false);
  });
});

describe("DatabaseDownFilter", () => {
  function answer(error: unknown) {
    const json = vi.fn();
    const status = vi.fn(() => ({ json }));
    const host = {
      switchToHttp: () => ({ getResponse: () => ({ status }) }),
    } as unknown as ArgumentsHost;
    new DatabaseDownFilter().catch(error, host);
    return { status, json };
  }

  it("answers 503 with a code the console says in its words", () => {
    const { status, json } = answer(drizzle({ code: "ECONNREFUSED" }));

    expect(status).toHaveBeenCalledWith(503);
    expect(json).toHaveBeenCalledWith({
      statusCode: 503,
      problem: "database_unavailable",
      message: "The database is unavailable.",
    });
  });

  it("leaves the refusals of the routes to Nest", () => {
    const filter = new DatabaseDownFilter();
    const handle = vi
      .spyOn(Object.getPrototypeOf(DatabaseDownFilter.prototype), "catch")
      .mockReturnValue(undefined);
    const host = {} as ArgumentsHost;
    const error = new BadRequestException("no");

    filter.catch(error, host);

    expect(handle).toHaveBeenCalledWith(error, host);
  });
});
