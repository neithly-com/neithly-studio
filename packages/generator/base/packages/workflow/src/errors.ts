/** A refusal the workflow decides, with the status an HTTP workflow answers with. */
export class WorkflowError extends Error {
  readonly status: number;

  // A sentence, as the client of the app reads it when the workflow says no more (test of
  // 2026-12-13, J20).
  constructor(status: number, message = `The workflow refused the request (status ${status}).`) {
    super(message);
    this.name = "WorkflowError";
    this.status = status;
  }
}

/** A failure that trying again would only repeat: no further attempt of its step. */
export class FinalError extends Error {
  readonly final = true;
}

export const isFinal = (error: unknown) => (error as { final?: unknown } | null)?.final === true;

/**
 * A refusal that comes from the moment, not from the request: asking again later may be answered,
 * so an idempotency key does not keep it.
 */
export class WorkflowBusy extends WorkflowError {}

/** What a transaction block cannot hold, said to whoever wrote the workflow. */
export function notInTransaction(what: string, block: string) {
  return new Error(
    `${what} cannot be called in the transaction ${block}: move it out of the block`,
  );
}

export function leftRunning(block: string) {
  return new Error(`The transaction ${block} ended while a step in it ran: await each step`);
}

/**
 * Once a statement failed, Postgres refuses the rest of the transaction: what the function of a
 * step caught is no longer a failure the engine can tell from its own. Gives the failure to report
 * for the step, if `error` is that refusal.
 */
export function swallowedStatement(error: unknown): Error | undefined {
  return (error as { cause?: { code?: string } }).cause?.code === "25P02"
    ? new Error("The step swallowed a failed statement: its transaction is aborted")
    : undefined;
}
