import { type ArgumentsHost, Catch, HttpException, HttpStatus, Logger } from "@nestjs/common";
import { BaseExceptionFilter } from "@nestjs/core";
import { DrizzleQueryError } from "drizzle-orm";

/** What Postgres says of a statement it refuses, as pg passes it on under the error of Drizzle. */
interface PostgresError {
  code: string;
  message: string;
  detail?: string;
  table?: string;
  column?: string;
  constraint?: string;
}

/** The error of Postgres under that of Drizzle, which only gives the statement and its values. */
function postgresErrorOf(error: DrizzleQueryError): PostgresError | undefined {
  const { cause } = error;
  if (cause === undefined || typeof (cause as { code?: unknown }).code !== "string") {
    return undefined;
  }
  const { code, message, detail, table, column, constraint } = cause as Partial<PostgresError>;
  const text = (value: unknown) => (typeof value === "string" ? value : undefined);
  return {
    code: code!,
    message: text(message) ?? "",
    detail: text(detail),
    table: text(table),
    column: text(column),
    constraint: text(constraint),
  };
}

/**
 * The columns a detail of Postgres names: « Key (site_id)=(…) is not present… » gives site_id. An
 * index that ignores letter case is named by its expression, « Key (lower(email))=… », or
 * `lower((code)::text)` for a varchar: the column is read in it.
 */
const columnsOf = (detail: string | undefined) =>
  /^Key \((.+?)\)=/
    .exec(detail ?? "")?.[1]
    ?.split(", ")
    .map((key) => /^lower\(\(?"?(\w+)/.exec(key)?.[1] ?? key);

/** What a request is answered: `fields` names what to correct, apart from the sentence. */
interface Refusal {
  status: number;
  message: string;
  fields?: string[];
}

/**
 * A value its type cannot read (data exceptions, class 22), in words: an identifier that is no
 * uuid, a number too large. Never the value itself, which may not be one the caller sent.
 */
function unreadableOf({ code, message }: PostgresError): string | undefined {
  switch (code) {
    case "22P02": {
      if (message.startsWith("invalid input value for enum ")) {
        return "A value is not one of the allowed values.";
      }
      const type = /^invalid input syntax for type ([^:]+):/.exec(message)?.[1];
      return `A value is not a valid ${type ?? "value"}.`;
    }
    case "22007":
    case "22008":
      return "A value is not a valid date or time.";
    case "22003":
      return "A number is out of range.";
    case "22001":
      return "A text is too long.";
    // The null character, which Postgres keeps in no text (22021) and in no jsonb (22P05).
    case "22021":
    case "22P05":
      return "A text holds a character that cannot be stored.";
    default:
      return undefined;
  }
}

/** What Node says when the server of the database cannot be reached, or cut the connection. */
const UNREACHABLE = /^(ECONNREFUSED|ECONNRESET|EPIPE|ETIMEDOUT|EHOSTUNREACH|ENOTFOUND|EAI_AGAIN)$/;

/**
 * Whether the database could not be asked: its server is away, restarting or full (class 08,
 * 57P0x, 53300), or pg lost or never got the connection, which it says without a code.
 */
function isUnavailable(error: DrizzleQueryError) {
  const { code, message } = (error.cause ?? {}) as { code?: unknown; message?: unknown };
  if (typeof code === "string") {
    return UNREACHABLE.test(code) || /^(08|57P0|53300)/.test(code);
  }
  return /Connection terminated|timeout exceeded when trying to connect/.test(String(message));
}

/** What the log keeps of the error of Postgres: names of the schema, never a value. */
const NAMES = ["code", "severity", "schema", "table", "column", "constraint", "routine"] as const;

/**
 * A failed statement as the log keeps it: the statement and what Postgres said, none of its values
 * (an email, a whole row). Those are in the `detail` of Postgres, quoted in its message for a data
 * exception (class 22), and in the error of Drizzle when it keeps the params of a statement.
 */
function loggedError(error: DrizzleQueryError): Error {
  const cause = (error.cause ?? {}) as Partial<Record<string, unknown>>;
  const said = typeof cause["message"] === "string" ? cause["message"] : "Failed query";
  const message = String(cause["code"]).startsWith("22")
    ? said.replace(/"[\s\S]*"/, '"[redacted]"')
    : said;
  const stack = typeof cause["stack"] === "string" ? cause["stack"] : "";
  const frames = stack.split("\n").filter((line) => /^\s+at /.test(line));
  const logged = Object.assign(new Error(message), { query: error.query });
  logged.stack = [`Error: ${message}`, ...frames].join("\n");
  for (const name of NAMES) {
    if (typeof cause[name] === "string") {
      Object.assign(logged, { [name]: cause[name] });
    }
  }
  return logged;
}

/**
 * A statement that the values of the caller made Postgres refuse, as the answer of a request: 400
 * when a value cannot be read as its type, 409 when the row conflicts with others (a value taken,
 * rows that still point to it), 422 when a value is wrong (a reference to no row, a value missing,
 * a check). Undefined for any other error, the server's. The sentences name no table and no
 * constraint: whoever calls the API may be the user of an application.
 */
export function refusalOf(error: PostgresError): Refusal | undefined {
  const unreadable = unreadableOf(error);
  if (unreadable) {
    return { status: HttpStatus.BAD_REQUEST, message: unreadable };
  }
  const columns = columnsOf(error.detail);
  switch (error.code) {
    // Refused for another transaction, and still after its replays (@repo/workflow), or in a
    // statement that has none: the same request may pass a moment later.
    case "40P01":
    case "40001":
      return {
        status: HttpStatus.SERVICE_UNAVAILABLE,
        message: "The database was busy with other requests: send this one again.",
      };
    case "23505":
      return {
        status: HttpStatus.CONFLICT,
        message:
          columns && columns.length > 1
            ? "These values are already taken."
            : "This value is already taken.",
        fields: columns,
      };
    // 23001 is what `on delete restrict` answers since Postgres 18, 23503 before it.
    case "23001":
    case "23503":
      // An update or a delete of a row that others point to.
      if (error.code === "23001" || error.detail?.includes("is still referenced")) {
        return {
          status: HttpStatus.CONFLICT,
          message: "This cannot be deleted or changed: other records still depend on it.",
        };
      }
      return {
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        message: "The linked record does not exist.",
        fields: columns,
      };
    case "23502":
      return {
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        message: "A required value is missing.",
        fields: error.column === undefined ? undefined : [error.column],
      };
    case "23514":
      return {
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        message: "A value breaks a rule of the data.",
      };
    default:
      return undefined;
  }
}

/**
 * A statement Postgres refused in a request (test of 2026-12-13, J21). A refusal of the caller's
 * values answers its status and what is wrong, where Nest answered a mute 500; a database that
 * cannot be asked, or too busy with other transactions, a 503. Any other is the server's: a 500,
 * logged under what Postgres said, as Nest would log it under « Failed query: … », the statement,
 * which hides why.
 */
@Catch(DrizzleQueryError)
export class DatabaseErrorFilter extends BaseExceptionFilter {
  private readonly logger = new Logger("Postgres");

  override catch(error: DrizzleQueryError, host: ArgumentsHost) {
    const postgres = postgresErrorOf(error);
    const logged = loggedError(error);
    const refusal = postgres && refusalOf(postgres);
    if (refusal) {
      // An unreadable value may be the server's own (a sum out of range in a step): kept in the
      // logs, under what Postgres said.
      if (refusal.status === Number(HttpStatus.BAD_REQUEST)) {
        this.logger.warn({ err: logged, code: postgres.code }, logged.message);
      }
      const { status, message, fields } = refusal;
      super.catch(
        new HttpException({ statusCode: status, message, ...(fields && { fields }) }, status),
        host,
      );
      return;
    }
    if (isUnavailable(error)) {
      this.logger.error({ err: logged }, "Postgres could not be reached");
      super.catch(
        new HttpException("The database is unavailable.", HttpStatus.SERVICE_UNAVAILABLE),
        host,
      );
      return;
    }
    this.logger.error({ err: logged, ...(postgres && { code: postgres.code }) }, logged.message);
    // The body Nest answers for an error it does not know, which it would log a second time.
    super.catch(
      new HttpException(
        { statusCode: HttpStatus.INTERNAL_SERVER_ERROR, message: "Internal server error" },
        HttpStatus.INTERNAL_SERVER_ERROR,
      ),
      host,
    );
  }
}
