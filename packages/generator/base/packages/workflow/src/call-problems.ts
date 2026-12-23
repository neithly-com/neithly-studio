import { DrizzleQueryError } from "drizzle-orm";

import { WorkflowError } from "./errors";

/** Why a call run in the request did not succeed: the status it answers, and its cause. */
export interface CallProblem {
  status: number;
  message: string;
}

/** How many refused or failed calls of a workflow are kept, the last ones. */
export const KEPT_PROBLEMS = 20;

/** At most this many characters of a cause: a line to read, not a document. */
const MAX_MESSAGE = 500;

/** The status of an error no one gave one to. */
const SERVER_ERROR = 500;

/**
 * The statements Postgres refuses, by the status the API answers them with (`refusalOf` of its
 * `database-errors.ts`): kept the same there, or the console would count as a failure what the
 * caller read as a refusal, or show another status than the one answered.
 */
function refusedStatus({ code, detail }: { code: string; detail?: unknown }) {
  switch (code) {
    case "22P02":
    case "22007":
    case "22008":
    case "22003":
    case "22001":
    case "22021":
    case "22P05":
      return 400;
    case "23001":
    case "23505":
      return 409;
    case "23503":
      return typeof detail === "string" && detail.includes("is still referenced") ? 409 : 422;
    case "23502":
    case "23514":
      return 422;
    case "40001":
    case "40P01":
      return 503;
    default:
      return undefined;
  }
}

/**
 * What Postgres said, without the values of the statement: its data errors (class 22) quote the
 * value they refuse, « invalid input syntax for type uuid: "…" ». Its other messages name tables,
 * columns and constraints; the values of a row are in its detail, never read here.
 */
const withoutValues = (code: string, message: string) =>
  code.startsWith("22") ? message.replace(/".*"/s, '"…"') : message;

function databaseProblem(error: DrizzleQueryError): CallProblem {
  const cause = error.cause as { code?: unknown; message?: unknown; detail?: unknown } | undefined;
  const said = typeof cause?.message === "string" && cause.message !== "" ? cause.message : null;
  if (typeof cause?.code !== "string") {
    return { status: SERVER_ERROR, message: said ?? "The database query failed" };
  }
  return {
    status: refusedStatus({ code: cause.code, detail: cause.detail }) ?? SERVER_ERROR,
    message:
      said === null ? `The database refused (${cause.code})` : withoutValues(cause.code, said),
  };
}

/** The status of an HttpException of Nest, told by its shape: the engine does not depend on Nest. */
function httpStatusOf(error: Error) {
  const { getStatus } = error as { getStatus?: unknown };
  const status: unknown = typeof getStatus === "function" ? getStatus.call(error) : undefined;
  return typeof status === "number" ? status : undefined;
}

function read(error: unknown): CallProblem {
  if (error instanceof DrizzleQueryError) {
    return databaseProblem(error);
  }
  if (!(error instanceof Error)) {
    // Whatever was thrown is not repeated: it may be a value of the call.
    return { status: SERVER_ERROR, message: "Something other than an error was thrown" };
  }
  return {
    status: error instanceof WorkflowError ? error.status : (httpStatusOf(error) ?? SERVER_ERROR),
    message: error.message || error.name,
  };
}

/** The status a call that threw `error` answers, and the cause to show for it. */
export function problemOf(error: unknown): CallProblem {
  const { status, message } = read(error);
  // An error that repeats the message of Drizzle carries the statement and its values after it.
  const said = message.replace(/Failed query:.*/s, "Failed query").replaceAll("\0", "");
  return { status, message: cut(said) };
}

const cut = (said: string) =>
  said.length > MAX_MESSAGE ? `${said.slice(0, MAX_MESSAGE - 1)}…` : said;

/** The cause of a call answered before its workflow ran: what the answer said. */
export function problemOfAnswer(status: number, message: string): CallProblem {
  return { status, message: cut(message.replaceAll("\0", "")) };
}

/** A refusal is what the caller asked wrongly (4xx); anything else that threw is a failure. */
export const isRefusal = ({ status }: Pick<CallProblem, "status">) => status >= 400 && status < 500;
