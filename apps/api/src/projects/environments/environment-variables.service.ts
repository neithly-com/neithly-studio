import { Inject, Injectable } from "@nestjs/common";
import { type Db, environmentsTable } from "@repo/db";
import {
  checkVariables,
  declaredVariables,
  type EnvironmentParams,
} from "@repo/environment-reader";
import { type EnvironmentVariables, servesAdmin } from "@repo/schemas";
import { and, eq } from "drizzle-orm";

import { DB } from "#src/database";
import { DEV_BRANCH } from "#src/projects/dev/dev.service";
import { AdminClient, httpErrorOf } from "#src/projects/environments/admin-client";
import { ProjectsService } from "#src/projects/projects.service";
import { ExecutorClient, ExecutorError } from "#src/projects/repository/executor-client";
import { refuse } from "#src/refusals";

/**
 * Which variables each API of an environment lacks of what its code expects (ADR 0043). The code
 * is the `apps/<slug>/.env.example` of the branch the environment runs; the API says, by name,
 * which of them it has no value for. A value never goes through here, in either direction.
 */
@Injectable()
export class EnvironmentVariablesService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(ProjectsService) private readonly projects: ProjectsService,
    @Inject(AdminClient) private readonly admin: AdminClient,
    @Inject(ExecutorClient) private readonly executor: ExecutorClient,
  ) {}

  async read(params: EnvironmentParams): Promise<EnvironmentVariables> {
    const [environment] = await this.db
      .select({
        branch: environmentsTable.branch,
        deployedByTool: environmentsTable.deployedByTool,
      })
      .from(environmentsTable)
      .where(
        and(
          eq(environmentsTable.id, params.environmentId),
          eq(environmentsTable.projectId, params.projectId),
        ),
      );
    if (!environment) {
      throw refuse.notFound("no_such_environment", "No such environment in this project");
    }
    // Dev follows `dev` until it is given another branch (ADR 0020).
    const branch = environment.branch ?? (environment.deployedByTool ? DEV_BRANCH : null);
    const deployed = (await this.projects.deployed(params)).filter((item) => servesAdmin(item));
    const applications = await Promise.all(
      deployed.map(async (item): Promise<EnvironmentVariables["applications"][number]> => {
        if (branch === null) {
          return {
            applicationId: item.applicationId,
            state: "no_branch",
            declared: 0,
            missing: [],
          };
        }
        const names = await this.declared(params.projectId, branch, item.slug);
        try {
          const check = await checkVariables(this.admin.reader, await item.target(), names);
          return check.state === "checked"
            ? { applicationId: item.applicationId, ...check }
            : {
                applicationId: item.applicationId,
                state: check.state,
                declared: names.length,
                missing: [],
                message: check.message,
              };
        } catch (error) {
          throw httpErrorOf(error);
        }
      }),
    );
    return { branch, applications };
  }

  /** What the code of an application expects: none where it has no `.env.example`. */
  private async declared(projectId: string, branch: string, slug: string) {
    try {
      const file = await this.executor.file(projectId, branch, `apps/${slug}/.env.example`);
      return declaredVariables(file.content ?? "");
    } catch (error) {
      if (error instanceof ExecutorError && error.statusCode === 404) {
        return [];
      }
      throw error;
    }
  }
}
