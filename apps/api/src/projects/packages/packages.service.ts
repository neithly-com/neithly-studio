import { Inject, Injectable, Logger } from "@nestjs/common";
import type { ChangePackage } from "@repo/schemas";

import { inBackground } from "#src/projects/background";
import { BranchCommits } from "#src/projects/branches/branch-commits.service";
import { DevService } from "#src/projects/dev/dev.service";
import type { CommitAuthor } from "#src/projects/repository/commit-author";
import { ExecutorClient } from "#src/projects/repository/executor-client";
import { RepositoryService } from "#src/projects/repository/repository.service";
import { refuse } from "#src/refusals";

const VERBS = { add: "add", update: "update", remove: "remove" } as const;

/** The packages of a project (ADR 0089): read in the registry, changed in one commit. */
@Injectable()
export class PackagesService {
  private readonly logger = new Logger(PackagesService.name);

  constructor(
    @Inject(RepositoryService) private readonly repositories: RepositoryService,
    @Inject(ExecutorClient) private readonly executor: ExecutorClient,
    @Inject(BranchCommits) private readonly branchCommits: BranchCommits,
    @Inject(DevService) private readonly dev: DevService,
  ) {}

  async search(text: string) {
    return { hits: await this.executor.searchPackages(text) };
  }

  details(name: string, version: string | undefined) {
    return this.executor.packageDetails(name, version);
  }

  /**
   * One commit on the branch that adds, updates or removes a package, signed by the account. An
   * install script runs only when an admin allowed that package here; the checks and Dev follow the
   * commit, as after any other.
   */
  async change(
    projectId: string,
    body: ChangePackage,
    author: CommitAuthor,
    { admin }: { admin: boolean },
  ) {
    if ((body.allowScripts?.length ?? 0) > 0 && !admin) {
      throw refuse.forbidden(
        "admin_only_scripts",
        "Only an admin can allow the install script of a package",
      );
    }
    await this.repositories.existing(projectId);
    await this.branchCommits.refuseProtected(projectId, body.branch);
    const where = body.target === "." ? "the project" : body.target;
    const job = await this.repositories.startPackages(
      projectId,
      body,
      `chore: ${VERBS[body.action]} ${body.name} ${body.action === "remove" ? "from" : "in"} ${where}`,
      author,
    );
    inBackground(this.logger, `Checks of ${projectId} on ${body.branch} not started`, () =>
      this.executor.startChecks(projectId, body.branch),
    );
    this.dev.inBackground(projectId, () => this.dev.redeploy(projectId, { branch: body.branch }));
    return job;
  }
}
