import { type Fix } from "#src/migrations/migration-fix";
import { type MigrationHint } from "#src/migrations/migration-hints";
import { type SearchQuery } from "#src/search";

/** A search in the files of a branch, with the drafts that stand for their files. */
export type SearchRequest = SearchQuery & {
  branch: string;
  /** `content` null: a draft that deletes its file. */
  drafts: { path: string; content: string | null }[];
};

export type RemoteInput = { url: string; token?: string | undefined };

/** A file in conflict to read, and the names git's marks give its two sides. */
export type ToolCodeConflictInput = { path: string; source: string; target: string };

/**
 * What the API asks of a project's Dev: its branch, and the admin key of each application. A
 * branch the repository lacks is made from its default branch, pushed with the token. `anyway`:
 * deployed though the migration of the branch could not be written, as someone asks by hand; a
 * commit, for that head of the branch alone, and a later one is held as before.
 */
export type DevInput = {
  branch: string;
  apps: { id: string; adminKey: string }[];
  /** What a person gave Dev (ADR 0084). */
  variables?: Record<string, string>;
  token?: string | undefined;
  anyway?: boolean | string;
};

/** What the API asks of a job that commits what it wrote: on its branch, as whom, pushed how. */
export type LockfileInput = {
  branch: string;
  message: string;
  author: { name: string; email: string };
  token?: string | undefined;
};

/** What the API asks of a migrations job: the commit it makes of what drizzle-kit wrote. */
export type MigrationsInput = {
  branch: string;
  /** The name drizzle-kit gives the migration: `init` for the first one. */
  name?: string | undefined;
  message: string;
  author: { name: string; email: string };
  token?: string | undefined;
  /** The answers to the questions drizzle-kit asked the job before: rename or new. */
  hints?: MigrationHint[] | undefined;
  /**
   * Puts the migrations of two branches in a row first, in a commit of its own with this message:
   * those drizzle-kit finds in conflict, and writes none after.
   */
  repair?: { message: string } | undefined;
  /**
   * Removes these migrations first, by their folders, in a commit of its own with this message:
   * all those that block Dev (`blockingMigrations`), none else.
   */
  remove?: { message: string; migrations: string[] } | undefined;
  /**
   * The fixes of the columns Dev would refuse (ADR 0087), one for each, or `undoAll`: the table
   * files are corrected and the pending migrations removed in a commit of its own with this
   * message, then the migration is written again, with the values in its SQL.
   */
  fix?: { message: string; fixes: Fix[]; undoAll?: boolean | undefined } | undefined;
};
