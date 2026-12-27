import type { LoggerService } from "@nestjs/common";
import {
  type Change,
  LOCK_FILE,
  lockSource,
  planEditedRuns,
  readLock,
} from "@repo/extensions/apply";

import { readAsNeeded } from "#src/extensions/read-as-needed";
import { messageOf } from "#src/projects/background";

/**
 * What a commit writes for the runs under way of the workflows of an extension whose files it
 * changes: their old code and their number, which no one has to think of (ADR 0097). `onBranch`
 * reads a file at the head, `rows` are the files the commit writes.
 */
export async function keptRuns(
  onBranch: (path: string) => Promise<string | undefined>,
  rows: readonly { path: string; content: string | null }[],
  logger: Pick<LoggerService, "warn">,
): Promise<Change[]> {
  // The package of an extension is named by its owner and its name.
  if (!rows.some((row) => /^packages\/[^/]+--[^/]+\/.*\.(?:ts|json)$/.test(row.path))) return [];
  const written = new Map(rows.map((row) => [row.path, row.content]));
  const { value } = await readAsNeeded(onBranch, (headFile) => {
    const projectFile = (path: string) =>
      written.has(path) ? (written.get(path) ?? undefined) : headFile(path);
    try {
      for (const read of [headFile, projectFile]) readLock(lockSource(read));
    } catch (error) {
      // Edited by hand to what the tool cannot read: it says nothing of the workflows, and the
      // commit that puts it right has to go through.
      logger.warn(`Runs under way not kept, ${LOCK_FILE} cannot be read: ${messageOf(error)}`);
      return [];
    }
    return planEditedRuns({ headFile, projectFile });
  });
  return value;
}
