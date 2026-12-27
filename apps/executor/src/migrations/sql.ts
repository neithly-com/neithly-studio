// The SQL of the migrations drizzle-kit writes, as the files of this folder read and write it.

/** What drizzle-kit writes between two statements of a migration. */
export const BREAKPOINT = "--> statement-breakpoint";

/** A name quoted as Postgres reads it. */
export const quote = (name: string) => `"${name.replaceAll('"', '""')}"`;

/** A name read between its quotes. */
export const unquote = (name: string) => name.replaceAll('""', '"');
