import { Inject, Injectable } from "@nestjs/common";
import { type Db, environmentsTable } from "@repo/db";
import {
  asksApiKey,
  checkVariables,
  expectedVariables,
  moduleKeyRoutes,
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

  /**
   * What the code of an application expects (`expectedVariables`): none where it has neither a
   * `.env.example` nor a module.
   */
  private async declared(projectId: string, branch: string, slug: string) {
    const [example, lock] = await Promise.all([
      this.text(projectId, branch, `apps/${slug}/.env.example`),
      this.lockText(projectId, branch),
    ]);
    const asksKey =
      /^API_KEY=/m.test(example ?? "") && (await this.asksKey(projectId, branch, slug, lock));
    return expectedVariables({ example: example ?? "", lock, slug, asksKey });
  }

  /** The lock of the modules, under its name or the one it had before the rename. */
  private async lockText(projectId: string, branch: string) {
    const OLD_lock = "nocode.extensions.json";
    return (
      (await this.text(projectId, branch, "neithly-studio.extensions.json")) ??
      (await this.text(projectId, branch, OLD_lock))
    );
  }

  /**
   * Whether a route of the application or of its modules asks its key; their files are read until
   * one does.
   */
  private async asksKey(projectId: string, branch: string, slug: string, lock: string | null) {
    const modules = moduleKeyRoutes(lock, slug);
    if (modules.forced) return true;
    const { paths } = await this.executor.fileList(projectId, branch);
    const controllers = paths.filter(
      (path) => path.startsWith(`apps/${slug}/src/`) && path.endsWith(".controller.ts"),
    );
    for (const path of [...controllers, ...modules.files]) {
      if (asksApiKey((await this.text(projectId, branch, path)) ?? "")) return true;
    }
    return false;
  }

  /** The text of a file of the branch, null when it is not there. */
  private async text(projectId: string, branch: string, path: string) {
    try {
      return (await this.executor.file(projectId, branch, path)).content ?? "";
    } catch (error) {
      if (error instanceof ExecutorError && error.statusCode === 404) {
        return null;
      }
      throw error;
    }
  }
}
