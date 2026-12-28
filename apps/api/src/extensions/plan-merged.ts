import { type InstallInput, type InstallResult, planInstallSet } from "@repo/extensions/apply";

import { readAsNeeded } from "#src/extensions/read-as-needed";

/** Before the path of a file asked as it is committed, as git writes it. */
const HEAD = "HEAD:";

type Merge = InstallResult["merges"][number];

/**
 * What installing a set of extensions comes to, with what the person changed merged in. The plan is
 * made again with the merged texts, since they tell whether the runs under way go on (ADR 0097).
 */
export async function planMerged({
  installs,
  project,
  reader,
  head,
  options,
  format = async (each) => each,
  merge,
}: {
  installs: readonly InstallInput[];
  /** The files of the project read so far, by their path. */
  project: ReadonlyMap<string, string>;
  reader: (path: string) => Promise<string | undefined>;
  /** The same, as the branch has it: without its drafts. */
  head: (path: string) => Promise<string | undefined>;
  options: Parameters<typeof planInstallSet>[1];
  /** The versions of a file as they are compared: formatted like the project's file (a commit formats it). */
  format?: (merge: Merge) => Promise<Merge>;
  merge: (merge: Merge) => Promise<{ content: string; conflicts: number }>;
}): Promise<{ result: InstallResult; conflicts: string[] }> {
  // A file the person added to the package is in no lock: read as the workflows import it.
  const planned = async (merged?: ReadonlyMap<string, string>) => {
    const from = (path: string) =>
      path.startsWith(HEAD) ? head(path.slice(HEAD.length)) : reader(path);
    const { value } = await readAsNeeded(from, (read) =>
      planInstallSet(
        installs.map((each) => ({
          ...each,
          headFile: (path: string) => read(`${HEAD}${path}`),
          projectFile: (path: string) =>
            project.get(path) ??
            (path.startsWith(`packages/${each.extension.key}/`) && /\.(?:ts|json)$/.test(path)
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
    const merged = await merge(await format(each));
    if (merged.conflicts > 0) conflicts.push(each.path);
    texts.set(each.path, merged.content);
  }
  return { result: await planned(texts), conflicts };
}
