import { keepPreviousData } from "@tanstack/react-query";

import { useListEnvironmentRows, useListProjects } from "#src/api/generated/api";
import type { Where } from "#src/components/extension-screens/document-field";
import { retryUnlessEnvironment } from "#src/lib/runs/runs";

/** More than a person can have of roles or profiles. */
const MOST = 50;

/**
 * The ids a person has in a table of the app (their role, their profiles), read on Dev as the
 * database pages read them: the same right, and only the one column asked for.
 */
export function usePersonRows(
  where: Where,
  spec: { table: string; user: string; value: string } | undefined,
  person: string,
) {
  const projects = useListProjects();
  const project = projects.data?.projects.find(
    (one) => one.id === where.projectId || one.slug === where.projectId,
  );
  const dev = project?.environments.find((environment) => environment.slug === "dev")?.id;
  const enabled = spec !== undefined && person !== "" && dev !== undefined;
  const read = useListEnvironmentRows(
    project?.id ?? where.projectId,
    dev ?? "",
    spec?.table ?? "",
    {
      limit: MOST,
      columns: spec?.value ?? "",
      filter: JSON.stringify([{ column: spec?.user ?? "", op: "eq", value: person }]),
    },
    { query: { enabled, placeholderData: keepPreviousData, retry: retryUnlessEnvironment } },
  );
  // The rows of the previous person are kept on screen while the next are read (no flicker), but
  // they are not these: until the answer is this person's, there is nothing to simulate with.
  const settled = enabled && !read.isPlaceholderData;
  const values = settled
    ? (read.data?.rows ?? []).flatMap((row) => {
        const found = row[spec.value];
        return typeof found === "string" || typeof found === "number" ? [String(found)] : [];
      })
    : [];
  return {
    values,
    loading: enabled && (read.isPending || read.isPlaceholderData),
    failed: settled && read.isError,
  };
}
