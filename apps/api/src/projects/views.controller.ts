import { Body, Controller, Inject, Param, UseFilters } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import {
  type HiddenParams,
  hiddenParamsSchema,
  hiddenStatsSchema,
  type NewSavedView,
  newSavedViewSchema,
  type ProjectParams,
  projectParamsSchema,
  type SaveView,
  savedViewSchema,
  savedViewsSchema,
  saveViewSchema,
  type ViewParams,
  viewParamsSchema,
} from "@repo/schemas";

import { ViewsService } from "#src/projects/branches/views.service";
import { EnvironmentErrorFilter } from "#src/projects/environments/admin-client";
import { HiddenStatsService } from "#src/projects/environments/hidden-stats.service";
import { OnAProject } from "#src/projects/on-a-project";
import { ExecutorErrorFilter } from "#src/projects/repository/executor-client";
import { Route } from "#src/routes/route";

/** What a project keeps for the console: its saved views of runs, and the statistics it hides. */
@ApiTags("projects")
@UseFilters(EnvironmentErrorFilter, ExecutorErrorFilter)
@Controller("projects")
export class ViewsController {
  constructor(
    @Inject(ViewsService) private readonly views: ViewsService,
    @Inject(HiddenStatsService) private readonly hiddenStats: HiddenStatsService,
  ) {}

  /** The views of the runs of a project, in the order they were saved (ADR 0018). */
  @Route.get(":projectId/views", {
    returns: { schema: savedViewsSchema, id: "SavedViews" },
  })
  @OnAProject("No such project", "projectId")
  listSavedViews(@Param({ schema: projectParamsSchema }) { projectId }: ProjectParams) {
    return this.views.list(projectId);
  }

  /** A view: a name and the conditions of the runs page. Fifty at most by project. */
  @Route.post(":projectId/views", {
    returns: { schema: savedViewSchema, id: "SavedView" },
    errors: { 409: "The project has a view of that name" },
  })
  @OnAProject("No such project", "projectId")
  createSavedView(
    @Param({ schema: projectParamsSchema }) { projectId }: ProjectParams,
    @Body({ schema: newSavedViewSchema }) body: NewSavedView,
  ) {
    return this.views.add(projectId, body);
  }

  /** Its name, its conditions, or both. */
  @Route.patch(":projectId/views/:viewId", {
    returns: { schema: savedViewSchema },
    errors: { 409: "The project has a view of that name" },
  })
  @OnAProject("No such view in this project", "projectId", "viewId")
  saveView(
    @Param({ schema: viewParamsSchema }) params: ViewParams,
    @Body({ schema: saveViewSchema }) body: SaveView,
  ) {
    return this.views.save(params.projectId, params.viewId, body);
  }

  @Route.delete(":projectId/views/:viewId", { returns: { none: "Removed" } })
  @OnAProject("No such view in this project", "projectId", "viewId")
  async deleteSavedView(@Param({ schema: viewParamsSchema }) params: ViewParams) {
    await this.views.remove(params.projectId, params.viewId);
  }

  /**
   * The workflows the statistics of the console leave out (ADR 0022, « Masquer des
   * statistiques »), in every environment of the project.
   */
  @Route.get(":projectId/hidden-stats", {
    returns: { schema: hiddenStatsSchema, id: "HiddenStats" },
  })
  @OnAProject("No such project", "projectId")
  listHiddenStats(@Param({ schema: projectParamsSchema }) { projectId }: ProjectParams) {
    return this.hiddenStats.list(projectId);
  }

  /** Leaves a workflow out of the statistics; again, nothing changes. */
  @Route.put(":projectId/hidden-stats/:workflow", { returns: { schema: hiddenStatsSchema } })
  @OnAProject("No such project", "projectId")
  hideStats(@Param({ schema: hiddenParamsSchema }) params: HiddenParams) {
    return this.hiddenStats.hide(params.projectId, params.workflow);
  }

  /** Counts a workflow in the statistics again. */
  @Route.delete(":projectId/hidden-stats/:workflow", { returns: { schema: hiddenStatsSchema } })
  @OnAProject("No such project", "projectId")
  showStats(@Param({ schema: hiddenParamsSchema }) params: HiddenParams) {
    return this.hiddenStats.show(params.projectId, params.workflow);
  }
}
