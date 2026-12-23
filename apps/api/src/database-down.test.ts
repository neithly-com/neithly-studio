import { type ArgumentsHost, BadRequestException } from "@nestjs/common";
import { describe, expect, it, vi } from "vitest";

import { DatabaseDownFilter, isDatabaseDown } from "#src/database-down";

describe("isDatabaseDown", () => {
  it.each([
    [
      "a refused connection under Drizzle",
      new Error("Failed query", { cause: { code: "ECONNREFUSED" } }),
    ],
    ["a server that shuts down", { code: "57P01" }],
    ["a pool that timed out", new Error("timeout exceeded when trying to connect")],
    ["a connection lost mid-query", new Error("Connection terminated unexpectedly")],
    [
      "both addresses of a host",
      Object.assign(new Error(""), { errors: [{ code: "ECONNREFUSED" }] }),
    ],
  ])("says yes of %s", (_name, error) => {
    expect(isDatabaseDown(error)).toBe(true);
  });

  it.each([
    ["a unique violation", new Error("Failed query", { cause: { code: "23505" } })],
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
    const { status, json } = answer(new Error("Failed query", { cause: { code: "ECONNREFUSED" } }));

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
