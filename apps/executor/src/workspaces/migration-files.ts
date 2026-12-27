import { CommandError } from "#src/command";
import { fixStatements } from "#src/migrations/migration-fix";
import { engineDrops } from "#src/migrations/migration-warnings";
import { Repository } from "#src/repository";
import type { Fill, WrittenFile } from "#src/workspaces/workspace-types";

/**
 * Puts the fixes in the SQL of the migrations drizzle-kit wrote: each in the first migration that
 * has the statement it changes. One that none has, a column the schema no longer asks for, stops
 * the commit: nothing is written that would not do what the person chose.
 */
export function fillMigrations(changes: WrittenFile[], fills: Fill[]): WrittenFile[] {
  const sqls = changes.map((change) => change.content);
  for (const { fix, blocker } of fills) {
    if (
      blocker.kind === "duplicate" ||
      fix.action === "undo" ||
      (fix.action === "optional" && blocker.kind !== "reference")
    )
      continue;
    const at = sqls.findIndex((sql, place) => {
      if (!changes[place]?.path.endsWith("/migration.sql")) return false;
      try {
        return fixStatements(sql, blocker, fix) !== sql;
      } catch {
        return false;
      }
    });
    if (at < 0) {
      throw new Error(`The migration written holds no statement for ${fix.table}.${fix.column}`);
    }
    sqls[at] = fixStatements(sqls[at] ?? "", blocker, fix);
  }
  return changes.map((change, place) => ({
    path: change.path,
    content: sqls[place] ?? change.content,
  }));
}

/**
 * Stops the commit of a migration that removes the workflow engine: its tables hold the runs and
 * the registry of every workflow, and a `schema.ts` that lost one export (a push, a merge, a
 * file taken away) is not a decision to lose them. The job fails, which holds Dev on the version
 * that runs, with its rows, as for any migration that could not be written.
 */
export function refuseEngineDrops(changes: WrittenFile[]): WrittenFile[] {
  const dropped = changes
    .filter((change) => change.path.endsWith("/migration.sql"))
    .flatMap((change) => engineDrops(change.content));
  if (dropped.length === 0) return changes;
  throw new Error(
    "The migration would delete the tables of the workflow engine, with every run and the registry of the workflows, and the tool does not write that. " +
      "Check that packages/db/src/schema.ts still exports @repo/workflow/tables. " +
      "If you mean to remove the engine, write the migration with drizzle-kit on your machine and commit it with the schema: the tool then has nothing left to write.",
  );
}

/** drizzle-kit generate of a project, as its package has it. */
export const GENERATE = ["--filter", "@repo/db", "db:generate"];
/** drizzle-kit generate reads the schema only: the address it is given is never reached. */
export const GENERATE_ENV = { DATABASE_URL: "postgres://generate@127.0.0.1:1/generate" };

/** What pnpm resolved of the packages of a project: its installs take nothing else. */
export const LOCKFILE = "pnpm-lock.yaml";
/** The files it resolves them from. Drafts of one leave the lockfile behind until their commit. */
export const MANIFESTS = /(?:^|\/)package\.json$|^pnpm-workspace\.yaml$/;

/** Where drizzle-kit writes the migrations of a project, as `pnpm bootstrap` has them. */
export const MIGRATIONS = "packages/db/migrations";
/** The migration a file belongs to: its folder there, its date and its name. */
export const migrationName = (path: string) =>
  path.slice(MIGRATIONS.length + 1).split("/")[0] ?? "";

/** An answer of git about commits, or no when the repository no longer has one of them. */
export async function ofCommits(ask: () => Promise<boolean>) {
  try {
    return await ask();
  } catch (error) {
    if (error instanceof CommandError && error.reason === "exit") return false;
    throw error;
  }
}

/**
 * Whether the migration of `failed`, a commit it could not be written after, is still missing at
 * `head`, for who is at `had`: not if they have that commit already, nor once one more was
 * written. Changing those that were there writes nothing of what is missing (M4).
 */
export const stillUnwritten = (
  repository: Repository,
  failed: string,
  head: string,
  had: string | null,
) =>
  // A commit the repository no longer has, its history rewritten: that job says nothing of it.
  ofCommits(async () => {
    if (had !== null && (await repository.isAncestor(failed, had))) return false;
    const added = await repository.addedFiles(failed, head, MIGRATIONS);
    return !added.some((path) => path.endsWith("/migration.sql"));
  });
