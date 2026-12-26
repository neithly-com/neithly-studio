import { type Change, planEditedRuns } from "@repo/extensions/apply";

import { readAsNeeded } from "#src/extensions/read-as-needed";

/**
 * What a commit writes for the runs under way of the workflows of an extension whose files it
 * changes: their old code and their number, which no one has to think of (ADR 0097). `onBranch`
 * reads a file at the head, `rows` are the files the commit writes.
 */
export async function keptRuns(
  onBranch: (path: string) => Promise<string | undefined>,
  rows: readonly { path: string; content: string | null }[],
): Promise<Change[]> {
  // The package of an extension is named by its owner and its name.
  if (!rows.some((row) => /^packages\/[^/]+--[^/]+\/.*\.ts$/.test(row.path))) return [];
  const written = new Map(rows.map((row) => [row.path, row.content]));
  const { value } = await readAsNeeded(onBranch, (headFile) => {
    const projectFile = (path: string) =>
      written.has(path) ? (written.get(path) ?? undefined) : headFile(path);
    try {
      return planEditedRuns({ headFile, projectFile });
    } catch {
      // A lock file the tool cannot read says nothing of the workflows.
      return [];
    }
  });
  return value;
}
