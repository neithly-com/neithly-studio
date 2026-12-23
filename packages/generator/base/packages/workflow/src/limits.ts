/**
 * What stops a workflow that would never end: a loop whose condition stays true, an event that
 * starts its own workflow again. Far above a normal use, and raised by the workflow that needs it.
 */
export const MAX_STEPS_OF_RUN = 10_000;
export const MAX_EVENT_CHAIN = 20;

/** The slugs a long chain names: enough to show what repeats. */
const CHAIN_SHOWN = 6;

export class StepLimitReached extends Error {
  override readonly name = "StepLimitReached";

  constructor(limit: number) {
    super(
      `Step limit reached (${limit}): the run was stopped, a loop may never end. Set maxSteps on the workflow if it needs more.`,
    );
  }
}

/** The emission that would make the chain longer than allowed: not tried again, the same each time. */
export class EventChainTooLong extends Error {
  override readonly name = "EventChainTooLong";
  readonly final = true;

  constructor(event: string, limit: number, workflows: readonly string[]) {
    const shown = workflows.slice(-CHAIN_SHOWN);
    const start = workflows.length > shown.length ? "… → " : "";
    super(
      `Event chain too long (${limit}): ${event} was not emitted, after ${start}${shown.join(" → ")}. Set maxEventChain on the workflow if it needs more.`,
    );
  }
}
