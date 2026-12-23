import type { MigrationTrial } from "#src/api/generated/api.schemas";
import { type MigrationBlocker } from "#src/components/migration-fix/fix-choices";

/** The migration a trial stops on, as its folder names it. */
export const migrationNamed = (path: string) => path.split("/").at(-2) ?? path;

/** What a trial that Dev would refuse says in a line: the migration, the columns, the tables. */
export function refusedBy(data: MigrationTrial | undefined) {
  const state = data?.trial;
  if (state?.state !== "blocked" || state.blockers.length === 0) return undefined;
  const blockers: MigrationBlocker[] = state.blockers;
  const first = blockers[0]!;
  const tables = new Set(blockers.map((one) => one.table).filter((name) => name != null));
  return { name: migrationNamed(first.migration), count: blockers.length, tables: tables.size };
}
