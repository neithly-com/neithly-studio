import { useGetRepository } from "#src/api/generated/api";
import type { Project } from "#src/api/generated/api.schemas";
import { useActivityMenu } from "#src/components/activity-menu";
import { ChecksStatus } from "#src/components/branch-checks";
import { DevStatus } from "#src/components/dev-status";
import { LockfileStatus } from "#src/components/lockfile-status";
import { TestsStatus } from "#src/components/tests-status";
import { devOf, startBranchOf } from "#src/lib/editor/editor-branch";

/**
 * The jobs of the branch (checks, packages, tests, Dev) as rows of the Activity menu, on the pages
 * of a project outside the editor, which draws them itself for the branch it shows. Here it is
 * the branch the editor opens on when none is asked (`startBranchOf`): Local's, else the default
 * one. The migrations stay in the editor, which opens the file a warning is about.
 */
export function BranchActivity({ project }: { project: Project }) {
  const menu = useActivityMenu();
  const workspace = useGetRepository(project.id).data?.workspace;
  // Without the menu, a job would draw its badge here, in the header.
  if (menu === null || !workspace) return null;
  const branch = startBranchOf(project, workspace);
  if (!workspace.branches.some((known) => known.name === branch)) return null;
  const dev = devOf(project, branch);
  return (
    <>
      <ChecksStatus projectId={project.id} branch={branch} />
      <TestsStatus projectId={project.id} branch={branch} />
      <LockfileStatus projectId={project.id} branch={branch} />
      {dev && <DevStatus project={project} environment={dev} />}
    </>
  );
}
