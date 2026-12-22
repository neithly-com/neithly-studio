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

/** The columns a detail of Postgres names: « Key (site_id)=(…) is not present… » gives site_id. */
const columnsOf = (detail: string | undefined) =>
  /^Key \(([^)]+)\)=/.exec(detail ?? "")?.[1]?.split(", ");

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
    default:
      return undefined;
  }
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
 * values answers its status and what is wrong, where Nest answered a mute 500. Any other is the
 * server's: a 500 still, logged under what Postgres said, as Nest would log it under « Failed
 * query: … », the statement, which hides why.
 */
@Catch(DrizzleQueryError)
export class DatabaseErrorFilter extends BaseExceptionFilter {
  private readonly logger = new Logger("Postgres");

  override catch(error: DrizzleQueryError, host: ArgumentsHost) {
    const postgres = postgresErrorOf(error);
    const refusal = postgres && refusalOf(postgres);
    if (refusal) {
      // An unreadable value may be the server's own (a sum out of range in a step): kept in the
      // logs, under what Postgres said.
      if (refusal.status === Number(HttpStatus.BAD_REQUEST)) {
        this.logger.warn({ err: error, code: postgres.code }, postgres.message);
      }
      const { status, message, fields } = refusal;
      super.catch(
        new HttpException({ statusCode: status, message, ...(fields && { fields }) }, status),
        host,
      );
      return;
    }
    this.logger.error(
      { err: error, ...(postgres && { code: postgres.code }) },
      postgres?.message || error.message,
    );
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
