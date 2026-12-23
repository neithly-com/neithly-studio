import { DrizzleQueryError } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { isRefusal, problemOf } from "./call-problems";
import { WorkflowBusy, WorkflowError } from "./errors";

/** The error of a failed query, as Drizzle throws it over that of pg. */
function queryError(cause: { code?: string; message: string; detail?: string }) {
  return new DrizzleQueryError(
    "insert into users (email) values ($1)",
    ["ada@example.com"],
    Object.assign(new Error(cause.message), cause),
  );
}

/** Shaped as an HttpException of Nest, which the engine does not import. */
class HttpLike extends Error {
  private readonly code: number;
  constructor(message: string, code: number) {
    super(message);
    this.code = code;
  }
  getStatus() {
    return this.code;
  }
}

describe("why a call run in the request did not succeed", () => {
  it.each([
    ["a workflow that refuses", new WorkflowError(401, "Wrong email or password"), 401],
    ["a call that must come back", new WorkflowBusy(409, "Another request runs"), 409],
    ["a refusal of Nest", new HttpLike("Forbidden", 403), 403],
    ["a value taken", queryError({ code: "23505", message: "duplicate key value" }), 409],
    ["a reference to no row", queryError({ code: "23503", message: "violates" }), 422],
    [
      "a row others point to",
      queryError({ code: "23503", message: "violates", detail: "Key is still referenced" }),
      409,
    ],
    ["a value missing", queryError({ code: "23502", message: "null value" }), 422],
    ["a check broken", queryError({ code: "23514", message: "violates check" }), 422],
    ["a delete that is restricted", queryError({ code: "23001", message: "restrict" }), 409],
    ...["22P02", "22007", "22008", "22003", "22001", "22021", "22P05"].map(
      (code): [string, Error, number] => [
        `a value Postgres cannot read (${code})`,
        queryError({ code, message: "invalid" }),
        400,
      ],
    ),
  ])("counts %s as a refusal", (_what, error, status) => {
    const problem = problemOf(error);
    expect(problem.status).toBe(status);
    expect(isRefusal(problem)).toBe(true);
  });

  it.each([
    ["an error of the code", new Error("BASIC_AUTH_SECRET is missing"), 500],
    ["a workflow that says 503", new WorkflowError(503, "Try later"), 503],
    ["an HttpException of 502", new HttpLike("Bad gateway", 502), 502],
    ["a table that is not there", queryError({ code: "42P01", message: "no relation" }), 500],
    ["a database that is down", queryError({ message: "connect ECONNREFUSED" }), 500],
    ["a deadlock", queryError({ code: "40P01", message: "deadlock detected" }), 503],
    ["a serialization failure", queryError({ code: "40001", message: "could not serialize" }), 503],
    ["what is no error", "boom", 500],
  ])("counts %s as a failure", (_what, error, status) => {
    const problem = problemOf(error);
    expect(problem.status).toBe(status);
    expect(isRefusal(problem)).toBe(false);
  });

  it("gives what Postgres said, never the statement nor its values", () => {
    const said = 'duplicate key value violates unique constraint "users_email_key"';
    const detail = "Key (email)=(ada@example.com) already exists.";
    expect(problemOf(queryError({ code: "23505", message: said, detail })).message).toBe(said);
  });

  it.each([
    ['invalid input syntax for type uuid: "ada@example.com"', "invalid input syntax for type uuid"],
    [
      'value "ada@example.com" is out of range for type integer',
      "is out of range for type integer",
    ],
    ['invalid input syntax for type json: "a "ada@example.com" b"', "type json"],
  ])("hides the value Postgres quotes: %s", (message, kept) => {
    const problem = problemOf(queryError({ code: "22P02", message }));
    expect(problem.message).toContain(kept);
    expect(problem.message).not.toContain("ada@example.com");
  });

  it("cuts the message of Drizzle that another error repeats", () => {
    const cause = queryError({ code: "23505", message: "duplicate" });
    const problem = problemOf(new Error(`Could not save: ${cause.message}`, { cause }));
    expect(problem.message).toBe("Could not save: Failed query");
  });

  it("does not repeat a value thrown in place of an error", () => {
    expect(problemOf("ada@example.com").message).not.toContain("ada");
  });

  it("cuts a cause too long to be read", () => {
    expect(problemOf(new Error("x".repeat(2000))).message).toHaveLength(500);
  });
});
