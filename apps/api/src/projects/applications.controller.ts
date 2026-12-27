import { Body, Controller, Inject, Param, Req, UseFilters } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import {
  type ApplicationParams,
  applicationParamsSchema,
  applicationSchema,
  applicationsReadSchema,
  type CreateApplication,
  createApplicationSchema,
  createdApplicationSchema,
  type ProjectParams,
  projectParamsSchema,
  type RenameApplication,
  renameApplicationSchema,
} from "@repo/schemas";

import type { SignedInRequest } from "#src/accounts/signed-in.guard";
import { ApplicationsService } from "#src/projects/applications.service";
import { EnvironmentErrorFilter } from "#src/projects/environments/admin-client";
import { OnAProject } from "#src/projects/on-a-project";
import { ProjectsService } from "#src/projects/projects.service";
import { ExecutorErrorFilter } from "#src/projects/repository/executor-client";
import { Route } from "#src/routes/route";

/** The applications of a project: the folders of `apps/` that its default branch holds. */
@ApiTags("projects")
@UseFilters(EnvironmentErrorFilter, ExecutorErrorFilter)
@Controller("projects")
export class ApplicationsController {
  constructor(
    @Inject(ApplicationsService) private readonly applications: ApplicationsService,
    @Inject(ProjectsService) private readonly projects: ProjectsService,
  ) {}

  /**
   * The applications of the project, read again in the folders `apps/*` of the default branch of
   * its repository: a new folder takes a row, a row whose folder is gone stays, said missing.
   * Without a repository, or with no executor answering, they are as last read.
   */
  @Route.get(":projectId/applications", {
    returns: { schema: applicationsReadSchema, id: "ApplicationsRead" },
  })
  @OnAProject("No such project", "projectId")
  readApplications(@Param({ schema: projectParamsSchema }) { projectId }: ProjectParams) {
    return this.applications.read(projectId);
  }

  /**
   * A new application (« Nouvelle application »): the files of its folder `apps/<slug>`, made from
   * the model of an API, as drafts of `branch`, all or none, and its row, « À venir » until the
   * default branch has its folder.
   */
  @Route.post(":projectId/applications", {
    returns: { schema: createdApplicationSchema, id: "CreatedApplication" },
    errors: {
      409: "The project has an application of that name or identifier, or 12 already; the branch is a protected environment's (branch_protected), or has the folder or a draft in it (file_exists): nothing is made",
      503: "The executor does not answer",
    },
  })
  @OnAProject("No such project, repository or branch", "projectId")
  createApplication(
    @Param({ schema: projectParamsSchema }) { projectId }: ProjectParams,
    @Body({ schema: createApplicationSchema }) body: CreateApplication,
  ) {
    return this.applications.create(projectId, body);
  }

  /** Its name and its group: its identifier and its type are its folder's. */
  @Route.patch(":projectId/applications/:applicationId", {
    returns: { schema: applicationSchema, id: "Application" },
    errors: { 409: "The project has an application of that name" },
  })
  @OnAProject("No such application in this project", "projectId", "applicationId")
  renameApplication(
    @Param({ schema: applicationParamsSchema }) params: ApplicationParams,
    @Body({ schema: renameApplicationSchema }) body: RenameApplication,
  ) {
    return this.projects.renameApplication(params.projectId, params.applicationId, body);
  }

  /** An application whose folder the default branch no longer has. */
  @Route.delete(":projectId/applications/:applicationId", {
    returns: { none: "Removed: every environment forgets its address and key" },
    errors: {
      403: "Only an admin removes an application that Production deploys",
      409: "The default branch has its folder: delete the folder first",
    },
  })
  @OnAProject("No such application in this project", "projectId", "applicationId")
  async deleteApplication(
    @Param({ schema: applicationParamsSchema }) params: ApplicationParams,
    @Req() request: SignedInRequest,
  ) {
    const isAdmin = !request.account || request.account.role === "admin";
    await this.applications.remove(params.projectId, params.applicationId, { isAdmin });
  }
}
