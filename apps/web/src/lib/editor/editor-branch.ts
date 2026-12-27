import type { Project, Repository } from "#src/api/generated/api.schemas";

type Workspace = NonNullable<Repository["workspace"]>;

/**
 * The branch the editor opens on when none is asked: Local's, `dev` (ADR 0020), where the work is
 * done; Production protects the default branch, where nothing is written. A repository without it
 * opens on its default branch.
 */
export function startBranchOf(project: Project, workspace: Workspace) {
  const local = project.environments.find((environment) => environment.readByBrowser)?.branch;
  return local != null && workspace.branches.some((known) => known.name === local)
    ? local
    : workspace.defaultBranch;
}

/** The environment the tool deploys from a branch (Dev, ADR 0020), if one runs it. */
export const devOf = (project: Project, branch: string) =>
  project.environments.find(
    (environment) => environment.deployedByTool && (environment.branch ?? "dev") === branch,
  );
