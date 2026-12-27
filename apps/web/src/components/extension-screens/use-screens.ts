import { useMemo } from "react";

import { useGetRepository, useReadExtensionScreens } from "#src/api/generated/api";
import type { Project } from "#src/api/generated/api.schemas";
import { startBranchOf } from "#src/lib/editor/editor-branch";
import { validScreens } from "#src/lib/extension-screens";

/**
 * The screens of the extensions of a project on a branch: `branch` when the page names one, else
 * the one the editor opens on. They follow the branch and its changes, so a screen is there as soon
 * as the files of its extension are, and gone with them (ADR 0090).
 */
export function useProjectScreens(project: Project | undefined, asked?: string) {
  const repository = useGetRepository(project?.id ?? "", {
    query: { enabled: project !== undefined && asked === undefined },
  });
  const workspace = repository.data?.workspace;
  const branch = asked ?? (project && workspace ? startBranchOf(project, workspace) : undefined);
  const read = useReadExtensionScreens(
    project?.id ?? "",
    { branch: branch ?? "" },
    { query: { enabled: project !== undefined && branch !== undefined, staleTime: 5000 } },
  );
  const screens = useMemo(() => (read.data ? validScreens(read.data) : []), [read.data]);
  return { branch, read, screens };
}
