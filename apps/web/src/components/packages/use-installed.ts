import { useQueries } from "@tanstack/react-query";
import { useQuery } from "@tanstack/react-query";

import {
  getReadDraftQueryOptions,
  getReadRepositoryFileQueryOptions,
  getReadRepositoryFilesQueryOptions,
  useListDrafts,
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
 * What each manifest of a branch holds, with its draft over it: a package added and not committed
 * is listed (ADR 0089). The same reads as the files of the editor, so that they are shared with it.
 */
export function useInstalled(projectId: string, branch: string) {
  const files = useQuery(getReadRepositoryFilesQueryOptions(projectId, { branch }));
  const drafts = useListDrafts(projectId, { branch }, { query: { staleTime: 10_000 } });
  const drafted = new Set(
    (drafts.data?.drafts ?? []).filter((draft) => draft.kind !== "deleted").map((d) => d.path),
  );
  const manifests = manifestsOf([...(files.data?.paths ?? []), ...drafted]);
  const reads = useQueries({
    queries: manifests.map((path) =>
      drafted.has(path)
        ? getReadDraftQueryOptions(projectId, { branch, path })
        : getReadRepositoryFileQueryOptions(
            projectId,
            { branch, path },
            { query: { staleTime: 30_000 } },
          ),
    ),
  }) as { data?: { content: string | null }; isPending: boolean; isError: boolean }[];
  const loading = files.isPending || drafts.isPending || reads.some((read) => read.isPending);
  const failed = files.isError || drafts.isError || reads.some((read) => read.isError);
  const targets: InstalledTarget[] = manifests.map((path, index) => ({
    target: targetOf(path),
    dependencies: dependenciesOf(reads[index]?.data?.content ?? ""),
  }));
  return { targets, loading, failed };
}
