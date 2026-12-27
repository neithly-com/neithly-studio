/** The code Postgres gave an error, which Drizzle wraps. */
export function codeOf(error: unknown): string | undefined {
  for (let current = error; current instanceof Error; current = current.cause) {
    const code = (current as { code?: unknown }).code;
    if (typeof code === "string") return code;
  }
  return undefined;
}

/** What Postgres said, under what Drizzle wraps it in (the statement and its parameters). */
export function reasonOf(error: unknown): string {
  for (let current = error; current instanceof Error; current = current.cause) {
    if (typeof (current as { code?: unknown }).code === "string") return current.message;
  }
  return error instanceof Error ? error.message : String(error);
}
