import { Body, Controller, Inject, Param, Req, UseFilters } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import {
  type CreateProject,
  createProjectSchema,
  type ProjectParams,
  projectParamsSchema,
  projectSchema,
  projectsSchema,
  type RenameProject,
  renameProjectSchema,
} from "@repo/schemas";

import { ProjectAccess } from "#src/accounts/project-access";
import type { SignedInRequest } from "#src/accounts/signed-in.guard";
import { EnvironmentErrorFilter } from "#src/projects/environments/admin-client";
import { invalid, OnAProject } from "#src/projects/on-a-project";
import { ProjectsService } from "#src/projects/projects.service";
import { ExecutorErrorFilter } from "#src/projects/repository/executor-client";
import { RepositoryService } from "#src/projects/repository/repository.service";
import { Route } from "#src/routes/route";

/** The projects of the platform: listed, made, opened, renamed and deleted. */
@ApiTags("projects")
@UseFilters(EnvironmentErrorFilter, ExecutorErrorFilter)
@Controller("projects")
export class ProjectsController {
  constructor(
    @Inject(ProjectsService) private readonly projects: ProjectsService,
    @Inject(RepositoryService) private readonly repositories: RepositoryService,
    @Inject(ProjectAccess) private readonly access: ProjectAccess,
  ) {}

  @Route.get(undefined, { returns: { schema: projectsSchema, id: "Projects" } })
  async listProjects(@Req() request: SignedInRequest) {
    return { projects: await this.projects.list(await this.access.reachOf(request.account)) };
  }

  /**
   * A project, its applications if the form gives them, and its four environments (Local, Dev,
   * Staging, Production), in one transaction. Without an identifier, the platform computes one from
   * the name. For the admins (ADR 0066), with a key too.
   */
  @Route.post(undefined, {
    access: "admin-role",
    returns: { schema: projectSchema, id: "Project" },
    errors: {
      403: "Only an admin makes a project",
      409: "The identifier or the name given is taken",
    },
  })
  @invalid
  createProject(@Body({ schema: createProjectSchema }) body: CreateProject) {
    return this.projects.create(body);
  }

  /**
   * Says the viewer opened the project (ADR 0079): a reader too, though it writes. An API key
   * does not count, so that a script is not named on the card.
   */
  @Route.post(":projectId/opened", { access: "reader", returns: { none: "Kept" } })
  @OnAProject("No such project", "projectId")
  async recordProjectOpened(
    @Param({ schema: projectParamsSchema }) { projectId }: ProjectParams,
    @Req() request: SignedInRequest,
  ) {
    if (request.viaKey) return;
    await this.projects.recordOpened(projectId, request.account?.id);
  }

  @Route.patch(":projectId", {
    returns: { schema: projectSchema },
    errors: { 409: "Another project has the name given" },
  })
  @OnAProject("No such project", "projectId")
  async renameProject(
    @Param({ schema: projectParamsSchema }) { projectId }: ProjectParams,
    @Body({ schema: renameProjectSchema }) body: RenameProject,
    @Req() request: SignedInRequest,
  ) {
    const reach = await this.access.reachOf(request.account);
    return this.projects.rename(projectId, body, reach);
  }

  @Route.delete(":projectId", {
    access: "admin-role",
    returns: { none: "Removed, with its environments and its workspace" },
    errors: {
      403: "Only an admin deletes a project",
      503: "The executor, which holds its workspace, does not answer: nothing is removed",
    },
  })
  @OnAProject("No such project", "projectId")
  async deleteProject(@Param({ schema: projectParamsSchema }) { projectId }: ProjectParams) {
    await this.repositories.forget(projectId);
    await this.projects.remove(projectId);
  }
}
