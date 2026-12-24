import { useQueries } from "@tanstack/react-query";
import { useQuery } from "@tanstack/react-query";

import {
  getReadRepositoryFileQueryOptions,
  getReadRepositoryFilesQueryOptions,
} from "#src/api/generated/api";
import {
  type Dependency,
  dependenciesOf,
  manifestsOf,
  targetOf,
} from "#src/components/packages/manifests";

export interface InstalledTarget {
  /** `.` for the root, else `apps/<name>` or `packages/<name>`. */
  target: string;
  dependencies: Dependency[];
}

/**
 * What each manifest of a branch holds, as committed: the same reads as the files of the editor,
 * so that they are shared with it. `undefined` while they are read.
 */
export function useInstalled(projectId: string, branch: string) {
  const files = useQuery(getReadRepositoryFilesQueryOptions(projectId, { branch }));
  const manifests = manifestsOf(files.data?.paths ?? []);
  const reads = useQueries({
    queries: manifests.map((path) =>
      getReadRepositoryFileQueryOptions(
        projectId,
        { branch, path },
        { query: { staleTime: 30_000 } },
      ),
    ),
  });
  const loading = files.isPending || reads.some((read) => read.isPending);
  const failed = files.isError || reads.some((read) => read.isError);
  const targets: InstalledTarget[] = manifests.map((path, index) => ({
    target: targetOf(path),
    dependencies: dependenciesOf(reads[index]?.data?.content ?? ""),
  }));
  return { targets, loading, failed };
}
