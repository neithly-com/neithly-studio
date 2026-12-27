import { type InstallInput, type InstallResult, planInstallSet } from "@repo/extensions/apply";

import { readAsNeeded } from "#src/extensions/read-as-needed";

type Merge = InstallResult["merges"][number];

/**
 * What installing a set of extensions comes to, with what the person changed merged in. The plan is
 * made again with the merged texts, since they tell whether the runs under way go on (ADR 0097).
 */
export async function planMerged({
  installs,
  project,
  reader,
  options,
  merge,
}: {
  installs: readonly InstallInput[];
  /** The files of the project read so far, by their path. */
  project: ReadonlyMap<string, string>;
  reader: (path: string) => Promise<string | undefined>;
  options: Parameters<typeof planInstallSet>[1];
  merge: (merge: Merge) => Promise<{ content: string; conflicts: number }>;
}): Promise<{ result: InstallResult; conflicts: string[] }> {
  // A file the person added to the package is in no lock: read as the workflows import it.
  const planned = async (merged?: ReadonlyMap<string, string>) => {
    const { value } = await readAsNeeded(reader, (read) =>
      planInstallSet(
        installs.map((each) => ({
          ...each,
          projectFile: (path: string) =>
            project.get(path) ??
            (path.startsWith(`packages/${each.extension.key}/`) && path.endsWith(".ts")
              ? read(path)
              : undefined),
          ...(merged ? { mergedFile: (path: string) => merged.get(path) } : {}),
        })),
        options,
      ),
    );
    return value;
  };
  const result = await planned();
  if (result.merges.length === 0) return { result, conflicts: [] };
  // Both the person and the new version changed these: merged as git does, in conflict markers
  // where they touch the same lines, to solve in the editor before the branch is merged.
  const conflicts: string[] = [];
  const texts = new Map<string, string>();
  for (const each of result.merges) {
    const merged = await merge(each);
    if (merged.conflicts > 0) conflicts.push(each.path);
    texts.set(each.path, merged.content);
  }
  return { result: await planned(texts), conflicts };
}
