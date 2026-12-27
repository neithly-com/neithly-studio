import {
  Body,
  Headers,
  Controller,
  Inject,
  Param,
  Res,
  StreamableFile,
  UseFilters,
} from "@nestjs/common";
import { ApiProduces, ApiTags } from "@nestjs/swagger";
import {
  type ProjectImage,
  type ProjectImageParams,
  projectImageParamsSchema,
  projectImageSchema,
  projectSchema,
} from "@repo/schemas";

import { EnvironmentErrorFilter } from "#src/projects/environments/admin-client";
import { OnAProject } from "#src/projects/on-a-project";
import { ProjectsService } from "#src/projects/projects.service";
import { ExecutorErrorFilter } from "#src/projects/repository/executor-client";
import { Route } from "#src/routes/route";

/** What the route of an image sets on its answer: no more of Express than that. */
interface ImageAnswer {
  setHeader(name: string, value: string): unknown;
  status(code: number): unknown;
}

/** The banner and the icon of a project. */
@ApiTags("projects")
@UseFilters(EnvironmentErrorFilter, ExecutorErrorFilter)
@Controller("projects")
export class ProjectImagesController {
  constructor(@Inject(ProjectsService) private readonly projects: ProjectsService) {}

  /** The banner image or the icon image of a project: its bytes, as they were set. */
  @Route.get(":projectId/images/:kind", {
    returns: { raw: "The image" },
    errors: { 304: "The browser has this image already (its ETag)" },
  })
  @OnAProject("No such project, or it has no such image", "projectId")
  @ApiProduces("image/png", "image/jpeg", "image/webp", "image/gif")
  async readProjectImage(
    @Param({ schema: projectImageParamsSchema }) { projectId, kind }: ProjectImageParams,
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
  @Route.put(":projectId/images/:kind", { returns: { schema: projectSchema } })
  @OnAProject("No such project", "projectId")
  setProjectImage(
    @Param({ schema: projectImageParamsSchema }) { projectId, kind }: ProjectImageParams,
    @Body({ schema: projectImageSchema }) body: ProjectImage,
  ) {
    return this.projects.setImage(projectId, kind, body);
  }

  /** Takes the banner image or the icon image away. */
  @Route.delete(":projectId/images/:kind", { returns: { schema: projectSchema } })
  @OnAProject("No such project", "projectId")
  removeProjectImage(
    @Param({ schema: projectImageParamsSchema }) { projectId, kind }: ProjectImageParams,
  ) {
    return this.projects.removeImage(projectId, kind);
  }
}
