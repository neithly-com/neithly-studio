import { Body, Controller, HttpCode, Param, Post, UseFilters, UseGuards } from "@nestjs/common";
import { z } from "zod";

import { MAX_FILES } from "#src/app.setup";
import { SecretGuard } from "#src/secret";
import { WorkspaceErrors } from "#src/workspaces.controller";
import { WorkspacesService } from "#src/workspaces.service";

/** The drafts of a branch, as the search takes them: the text each saves, null where it deletes. */
const indexWithDraftsSchema = z.object({
  branch: z.string().min(1).max(200),
  drafts: z
    .array(
      z.object({
        path: z.string().min(1).max(1024),
        content: z
          .string()
          .max(2 * 1024 * 1024)
          .nullable(),
      }),
    )
    .max(MAX_FILES),
});

/** The element index of a branch with its drafts over its head (#2093). */
@Controller("v1/projects/:projectId")
@UseGuards(SecretGuard)
@UseFilters(WorkspaceErrors)
export class BranchIndexController {
  constructor(private readonly workspaces: WorkspacesService) {}

  @Post("index")
  @HttpCode(200)
  readIndexWithDrafts(
    @Param("projectId") projectId: string,
    @Body({ schema: indexWithDraftsSchema }) body: z.output<typeof indexWithDraftsSchema>,
  ) {
    return this.workspaces.indexWithDrafts(
      projectId,
      body.branch,
      body.drafts.map(({ path, content }) => ({ path, text: content })),
    );
  }
}
