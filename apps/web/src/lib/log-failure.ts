/**
 * Keeps the cause of a failure that a screen handles another way (a notice, a fallback, "not
 * complete"): the person sees the outcome, whoever debugs the console finds why. Only the message
 * is logged, never the object, which could carry a request body.
 */
export function logFailure(what: string, error: unknown) {
  console.warn(`${what}: ${error instanceof Error ? error.message : String(error)}`);
}
