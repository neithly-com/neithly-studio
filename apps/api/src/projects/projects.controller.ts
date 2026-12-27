import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Put,
  Req,
  Res,
  SerializeOptions,
  StreamableFile,
  UseFilters,
} from "@nestjs/common";
import {
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiProduces,
  ApiResponse,
  ApiServiceUnavailableResponse,
  ApiTags,
} from "@nestjs/swagger";
import {
  createProjectSchema,
  environmentSchema,
  PROJECT_IMAGE_KINDS,
  projectImageSchema,
  projectSchema,
  projectsSchema,
  renameProjectSchema,
  saveEnvironmentSchema,
} from "@repo/schemas";
import { z } from "zod";

import { ProjectAccess } from "#src/accounts/project-access";
import { AdminRole, ForReaders, type SignedInRequest } from "#src/accounts/signed-in.guard";
import { AdminClient, EnvironmentErrorFilter } from "#src/projects/environments/admin-client";
import { EnvironmentHealthService } from "#src/projects/environments/environment-health";
import { EnvironmentVariablesService } from "#src/projects/environments/environment-variables.service";
import { SecretColumnsService } from "#src/projects/environments/secret-columns.service";
import { invalid, OnAProject } from "#src/projects/on-a-project";
import { ProjectsService } from "#src/projects/projects.service";
import { ExecutorErrorFilter } from "#src/projects/repository/executor-client";
import { RepositoryService } from "#src/projects/repository/repository.service";

const projectParams = z.object({ projectId: z.uuid() });
const projectImageParams = projectParams.extend({ kind: z.enum(PROJECT_IMAGE_KINDS) });

/** What a route sets on its answer beside its body: no more of Express than that. */
interface HeadersAnswer {
  setHeader(name: string, value: string): unknown;
}

/** What the route of an image sets on its answer. */
interface ImageAnswer extends HeadersAnswer {
  status(code: number): unknown;
}
const environmentParams = projectParams.extend({ environmentId: z.uuid() });

/**
 * The projects of the platform, their environments, and what each environment's admin API says
 * of its runs: the platform relays it, with the key it keeps sealed.
 */
@ApiTags("projects")
@UseFilters(EnvironmentErrorFilter, ExecutorErrorFilter)
@Controller("projects")
export class ProjectsController {
  constructor(
    @Inject(ProjectsService) private readonly projects: ProjectsService,
    @Inject(AdminClient) private readonly admin: AdminClient,
    @Inject(EnvironmentHealthService) private readonly health: EnvironmentHealthService,
    @Inject(RepositoryService) private readonly repositories: RepositoryService,
    @Inject(EnvironmentVariablesService)
    private readonly variables: EnvironmentVariablesService,
    @Inject(ProjectAccess) private readonly access: ProjectAccess,
    @Inject(SecretColumnsService) private readonly secrets: SecretColumnsService,
  ) {}

  @Get()
  @SerializeOptions({ schema: projectsSchema })
  @ApiOkResponse({ standardSchema: projectsSchema.meta({ id: "Projects" }) })
  async listProjects(@Req() request: SignedInRequest) {
    return { projects: await this.projects.list(await this.access.reachOf(request.account)) };
  }

  /**
   * A project, its applications if the form gives them, and its four environments (Local, Dev,
   * Staging, Production), in one transaction. Without an identifier, the platform computes one from
   * the name. For the admins (ADR 0066), with a key too.
   */
  @Post()
  @AdminRole()
  @SerializeOptions({ schema: projectSchema })
  @ApiCreatedResponse({ standardSchema: projectSchema.meta({ id: "Project" }) })
  @ApiConflictResponse({ description: "The identifier or the name given is taken" })
  @ApiForbiddenResponse({ description: "Only an admin makes a project" })
  @invalid
  createProject(@Body({ schema: createProjectSchema }) body: z.output<typeof createProjectSchema>) {
    return this.projects.create(body);
  }

  /**
   * Says the viewer opened the project (ADR 0079): a reader too, though it writes. An API key
   * does not count, so that a script is not named on the card.
   */
  @Post(":projectId/opened")
  @ForReaders()
  @HttpCode(204)
  @OnAProject("No such project", "projectId")
  @ApiNoContentResponse({ description: "Kept" })
  async recordProjectOpened(
    @Param({ schema: projectParams }) { projectId }: z.output<typeof projectParams>,
    @Req() request: SignedInRequest,
  ) {
    if (request.viaKey) return;
    await this.projects.recordOpened(projectId, request.account?.id);
  }

  /** The banner image or the icon image of a project: its bytes, as they were set. */
  @Get(":projectId/images/:kind")
  @OnAProject("No such project, or it has no such image", "projectId")
  @ApiProduces("image/png", "image/jpeg", "image/webp", "image/gif")
  @ApiResponse({ status: 200, description: "The image" })
  @ApiResponse({ status: 304, description: "The browser has this image already (its ETag)" })
  async readProjectImage(
    @Param({ schema: projectImageParams }) { projectId, kind }: z.output<typeof projectImageParams>,
    @Headers("if-none-match") seen: string | undefined,
    @Res({ passthrough: true }) answer: ImageAnswer,
  ) {
    const image = await this.projects.image(projectId, kind);
    const etag = `"${image.updatedAt.getTime()}"`;
    answer.setHeader("ETag", etag);
    answer.setHeader("Cache-Control", "private, no-cache");
    answer.setHeader("X-Content-Type-Options", "nosniff");
    answer.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
    if (seen?.split(",").some((tag) => tag.trim() === etag)) {
      answer.status(304);
      return undefined;
    }
    return new StreamableFile(image.data, { type: image.contentType, length: image.data.length });
  }

  /** Sets the banner image or the icon image, replacing the one there was. */
  @Put(":projectId/images/:kind")
  @OnAProject("No such project", "projectId")
  @SerializeOptions({ schema: projectSchema })
  @ApiOkResponse({ standardSchema: projectSchema })
  setProjectImage(
    @Param({ schema: projectImageParams }) { projectId, kind }: z.output<typeof projectImageParams>,
    @Body({ schema: projectImageSchema }) body: z.output<typeof projectImageSchema>,
  ) {
    return this.projects.setImage(projectId, kind, body);
  }

  /** Takes the banner image or the icon image away. */
  @Delete(":projectId/images/:kind")
  @OnAProject("No such project", "projectId")
  @SerializeOptions({ schema: projectSchema })
  @ApiOkResponse({ standardSchema: projectSchema })
  removeProjectImage(
    @Param({ schema: projectImageParams }) { projectId, kind }: z.output<typeof projectImageParams>,
  ) {
    return this.projects.removeImage(projectId, kind);
  }

  @Patch(":projectId")
  @OnAProject("No such project", "projectId")
  @SerializeOptions({ schema: projectSchema })
  @ApiOkResponse({ standardSchema: projectSchema })
  @ApiConflictResponse({ description: "Another project has the name given" })
  async renameProject(
    @Param({ schema: projectParams }) { projectId }: z.output<typeof projectParams>,
    @Body({ schema: renameProjectSchema }) body: z.output<typeof renameProjectSchema>,
    @Req() request: SignedInRequest,
  ) {
    const reach = await this.access.reachOf(request.account);
    return this.projects.rename(projectId, body, reach);
  }

  @Delete(":projectId")
  @AdminRole()
  @HttpCode(204)
  @OnAProject("No such project", "projectId")
  @ApiNoContentResponse({ description: "Removed, with its environments and its workspace" })
  @ApiForbiddenResponse({ description: "Only an admin deletes a project" })
  @ApiServiceUnavailableResponse({
    description: "The executor, which holds its workspace, does not answer: nothing is removed",
  })
  async deleteProject(
    @Param({ schema: projectParams }) { projectId }: z.output<typeof projectParams>,
  ) {
    await this.repositories.forget(projectId);
    await this.projects.remove(projectId);
  }

  /**
   * Its name, and what it deploys of each application: a key left out stays, at its address. The
   * four environments of a project come and go with it: none is added or deleted alone.
   */
  @Put(":projectId/environments/:environmentId")
  @OnAProject("No such environment in this project", "projectId", "environmentId")
  @SerializeOptions({ schema: environmentSchema })
  @ApiOkResponse({ standardSchema: environmentSchema.meta({ id: "Environment" }) })
  @ApiConflictResponse({
    description: "The project has an environment of that name, or its applications changed",
  })
  @ApiForbiddenResponse({
    description:
      "Only an admin takes the protection of an environment away, and changes the admin key or an address of Production",
  })
  @ApiServiceUnavailableResponse({
    description:
      "Dev: the executor does not answer, or has no bases for it (dev_unavailable); nothing is saved",
  })
  async saveEnvironment(
    @Param({ schema: environmentParams }) params: z.output<typeof environmentParams>,
    @Body({ schema: saveEnvironmentSchema }) body: z.output<typeof saveEnvironmentSchema>,
    @Req() request: SignedInRequest,
  ) {
    try {
      // Closed unless the guard found an admin: no route is reached without an account (ADR 0088).
      const isAdmin = request.account?.role === "admin";
      return await this.projects.saveEnvironment(params.projectId, params.environmentId, body, {
        isAdmin,
      });
    } finally {
      // Another key, address or branch: the health read with the old ones is not shared again.
      // After a failure too, which may come once the save is committed.
      this.health.forgetHealth(params.environmentId);
    }
  }
}
