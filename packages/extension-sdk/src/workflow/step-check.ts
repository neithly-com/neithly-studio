import { AsyncLocalStorage } from "node:async_hooks";

/** Throws when `what` is used around the steps of a workflow rather than in one. */
export type StepCheck = (what: string) => void;

/** The check of the workflow around a call: what a file imports, as `email`, reads it from here. */
export const stepCheck = new AsyncLocalStorage<StepCheck>();

/** `stepInfo`, of the engine, throws where there is no step. */
export const checkedBy =
  (stepInfo: () => unknown): StepCheck =>
  (what) => {
    try {
      stepInfo();
    } catch {
      throw new Error(
        `${what} is used in a step of a workflow only: what is around the steps runs again each time the run goes on`,
      );
    }
  };
