/** The code of an error, when it has one that is text: the mark of an error of Postgres. */
function textCode(error: Error): string | undefined {
  return "code" in error && typeof error.code === "string" ? error.code : undefined;
}

/** The code Postgres gave an error, which Drizzle wraps. */
export function codeOf(error: unknown): string | undefined {
  for (let current = error; current instanceof Error; current = current.cause) {
    const code = textCode(current);
    if (code !== undefined) return code;
  }
  return undefined;
}

/** What Postgres said, under what Drizzle wraps it in (the statement and its parameters). */
export function reasonOf(error: unknown): string {
  for (let current = error; current instanceof Error; current = current.cause) {
    if (textCode(current) !== undefined) return current.message;
  }
  return error instanceof Error ? error.message : String(error);
}
