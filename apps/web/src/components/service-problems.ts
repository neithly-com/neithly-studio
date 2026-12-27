import {
  type IndexedFile,
  placeOf,
  type Problem,
  readFile,
  serviceProblemsOf,
} from "@repo/element-index";
import { useQueries } from "@tanstack/react-query";
import { useMemo } from "react";

import { readShown } from "#src/components/new-element";

/** No warning: always the same array, so that a file with no service call changes nothing. */
const NONE: Problem[] = [];

/**
 * The warnings for what a controller does in a transaction through the services it injects, read
 * from the services as the drafts have them. The index of the branch is made from what is
 * committed: before, a service that was only a draft warned of nothing, at the very time it was
 * written for (test of 2026-12-26).
 */
export function useServiceProblems(
  projectId: string,
  branch: string,
  file: IndexedFile | undefined,
  drafts: readonly { path: string; updatedAt?: unknown }[],
) {
  const paths = useMemo(
    () =>
      file
        ? [
            ...new Set(
              (file.serviceCalls ?? []).map(
                (call) => `${placeOf(file.path, call.reference).split("#")[0]}.ts`,
              ),
            ),
          ]
        : [],
    [file],
  );
  // What the drafts say: a service saved again is read again.
  const saved = drafts.map((draft) => `${draft.path}@${String(draft.updatedAt)}`).join(",");
  const services = useQueries({
    queries: paths.map((path) => ({
      queryKey: ["service-http", projectId, branch, path, saved],
      queryFn: () =>
        readShown(projectId, branch, path).then(
          (shown) => (shown ? readFile(path, shown.text) : null),
          () => null,
        ),
      staleTime: 30_000,
      retry: false,
    })),
    // The files read, the same array while none changes: the pane rebuilds what it shows from it.
    combine: (results) => results.map((result) => result.data),
  });
  return useMemo(
    () =>
      file && file.serviceCalls
        ? serviceProblemsOf(
            file,
            services.flatMap((each) => (each ? [each] : [])),
          )
        : NONE,
    [file, services],
  );
}
