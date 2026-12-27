import { z } from "zod";

import { ApiError } from "#src/api";

/** What the tools that act say of asking the person, in their descriptions. */
export const ASKS =
  "Settle by yourself what holds it. What you cannot settle is a person's choice: call again with `askConfirmation: true`, and the person of your API key is asked in the console, where they read what would happen and authorise it or refuse. Nothing is done meanwhile: the answer gives a `confirmationId` to follow with get_confirmation.";

export const askConfirmation = z
  .boolean()
  .optional()
  .describe("Ask the person of the key to authorise it, when a warning you cannot settle holds it");

/**
 * What a call answers, or that the person is asked: the API kept the action (ADR 0111). That is no
 * error of the assistant, who waits for the answer.
 */
export async function orAsked(call: () => Promise<unknown>) {
  try {
    return await call();
  } catch (error) {
    if (!(error instanceof ApiError) || error.refusal.confirmationId === undefined) throw error;
    return {
      status: "asked",
      confirmationId: error.refusal.confirmationId,
      message: error.message,
      next: "Nothing is done by this call. Call get_confirmation now. `waiting`: tell the person that a request waits for them in the console (a banner at the top, for 15 minutes), then read it again; once authorised the tool does it itself, do not call again. `refused`: they already said no to this very action, so do not ask again; settle what holds it instead.",
    };
  }
}

/** The errors of the editor, which the API does not read, as the person is told them. */
export const reportedOf = (errors: readonly { path: string; message: string }[]) =>
  errors.slice(0, 50).map(({ path, message }) => `${path}: ${message}`.slice(0, 500));
