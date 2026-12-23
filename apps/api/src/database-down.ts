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
 * Whether an error comes from the Postgres client: Drizzle's own error, or one raised inside `pg`.
 * A refused connection to anything else (Valkey, an executor, GitHub) must stay what it is.
 */
function fromPostgres(error: { name?: unknown; stack?: unknown }) {
  return (
    error.name === "DrizzleQueryError" ||
    (typeof error.stack === "string" &&
      /node_modules\/(\.pnpm\/[^/]+\/node_modules\/)?(pg|pg-pool)\//.test(error.stack))
  );
}

/**
 * Whether an error is the database being out of reach, not a statement it refused: the error
 * itself, or one of its causes (Drizzle wraps the driver's error under `cause`). The codes only
 * Postgres says count anywhere; a system error (refused, reset…) counts when the error or a cause
 * has a Postgres client behind it.
 */
export function isDatabaseDown(error: unknown) {
  const chain: object[] = [];
  const visit = (at: unknown, depth: number) => {
    if (!at || typeof at !== "object" || depth >= 5) return;
    chain.push(at);
    const { cause, errors } = at as { cause?: unknown; errors?: unknown };
    visit(cause, depth + 1);
    if (Array.isArray(errors)) for (const inner of errors) visit(inner, depth + 1);
  };
  visit(error, 0);
  const postgres = chain.some((at) => fromPostgres(at));
  return chain.some((at) => {
    const { code, message } = at as { code?: unknown; message?: unknown };
    if (typeof code === "string") {
      if (SERVER_CODES.has(code) || code.startsWith("08")) return true;
      if (CONNECTION_CODES.has(code) && postgres) return true;
    }
    return postgres && typeof message === "string" && CONNECTION_WORDS.test(message);
  });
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
