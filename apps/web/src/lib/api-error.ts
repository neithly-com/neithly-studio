import { FAILED_DEPENDENCY } from "@repo/schemas";

/** What the generated client throws when the API answers other than 2xx. */
interface Failed {
  status?: number;
  info?: { problem?: string; said?: string; message?: unknown; paths?: string[] };
}

const failed = (error: unknown) => error as Failed | null | undefined;

/** The HTTP status of a failed request; nothing when it got no answer. */
export const statusOf = (error: unknown) => failed(error)?.status;

/** What the API answered with its refusal, whole. */
export const answeredInfo = (error: unknown): unknown => failed(error)?.info;

/** The code the API gives its refusal. */
export const answeredProblem = (error: unknown) => failed(error)?.info?.problem;

/** What the project or the host of the remote said, when the API passes it on. */
export const answeredSaid = (error: unknown) => failed(error)?.info?.said;

/** The files the refusal names. */
export const answeredPaths = (error: unknown) => failed(error)?.info?.paths ?? [];

/** The message of the answer when it is one sentence, "" without. */
export function answeredText(error: unknown) {
  const message = failed(error)?.info?.message;
  return typeof message === "string" ? message : "";
}

/** The message of the answer, its sentences joined when the API gives several. */
export function answeredMessage(error: unknown) {
  const message = failed(error)?.info?.message;
  return Array.isArray(message) ? message.join(" ; ") : answeredText(error);
}

/**
 * A 4xx: the platform refused the request itself (a run it does not have, a malformed id). Not the
 * one about what it asked and that failed: the same request may go through a moment later.
 */
export function isClientError(error: unknown) {
  const status = statusOf(error);
  return (
    typeof status === "number" && status >= 400 && status < 500 && status !== FAILED_DEPENDENCY
  );
}
