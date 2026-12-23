import { type ArgumentsHost, Catch, HttpException } from "@nestjs/common";
import { BaseExceptionFilter } from "@nestjs/core";

import { refuse } from "#src/refusals";

/** The system errors of a connection that cannot be made or was lost. */
const CONNECTION_CODES = new Set([
  "ECONNREFUSED",
  "ECONNRESET",
  "ETIMEDOUT",
  "EHOSTUNREACH",
  "ENOTFOUND",
  "EAI_AGAIN",
  "EPIPE",
]);

/** What Postgres says when it shuts down, restarts, or takes no more connections (classes 08, 57P). */
const SERVER_CODES = new Set(["57P01", "57P02", "57P03", "53300"]);

/** Drivers say the same in words, when a pool has no code to give. */
const CONNECTION_WORDS =
  /connection terminated|connection timeout|timeout exceeded when trying to connect|server closed the connection|the database system is (starting up|shutting down)|Client has encountered a connection error/i;

/**
 * Whether an error is the database being out of reach, not a statement it refused: the error
 * itself, or one of its causes (Drizzle wraps the driver's error under `cause`).
 */
export function isDatabaseDown(error: unknown) {
  for (let at = error, depth = 0; at && typeof at === "object" && depth < 5; depth += 1) {
    const { code, message, cause, errors } = at as {
      code?: unknown;
      message?: unknown;
      cause?: unknown;
      errors?: unknown;
    };
    if (typeof code === "string") {
      if (CONNECTION_CODES.has(code) || SERVER_CODES.has(code) || code.startsWith("08"))
        return true;
    }
    if (typeof message === "string" && CONNECTION_WORDS.test(message)) return true;
    // An AggregateError, as Node gives when a host has two addresses and none answers.
    if (Array.isArray(errors) && errors.some((inner) => isDatabaseDown(inner))) return true;
    at = cause;
  }
  return false;
}

/**
 * A database that does not answer is a 503 the console says in words, not a 500 « Internal server
 * error » (scenario 17, R3): the same answer from every route, so that the console and the MCP
 * server tell it from a defect. Only the errors that say the connection is gone; any other stays a
 * 500 with its own log.
 */
@Catch()
export class DatabaseDownFilter extends BaseExceptionFilter {
  override catch(error: unknown, host: ArgumentsHost) {
    if (error instanceof HttpException || !isDatabaseDown(error)) {
      super.catch(error, host);
      return;
    }
    const response = host
      .switchToHttp()
      .getResponse<{ err?: unknown; status(code: number): { json(body: unknown): void } }>();
    // Logged by pino-http with the answer.
    response.err = error;
    const refusal = refuse.unavailable("database_unavailable", "The database is unavailable.");
    response.status(503).json(refusal.getResponse());
  }
}
