import { Body, Controller, Inject, Param, UseFilters } from "@nestjs/common";
import { ApiConflictResponse, ApiPayloadTooLargeResponse, ApiTags } from "@nestjs/swagger";
import {
  addedPieceSchema,
  type AddPiece,
  addPieceSchema,
  type DeleteFile,
  deleteFileSchema,
  deletedFileSchema,
  type MoveDraft,
  moveDraftSchema,
  movedDraftsSchema,
  type ProjectParams,
  projectParamsSchema,
} from "@repo/schemas";

import { DraftMovesService } from "#src/projects/branches/draft-moves.service";
import { error, OnTheDrafts } from "#src/projects/branches/on-the-drafts";
import { PiecesService } from "#src/projects/branches/pieces.service";
import { ExecutorErrorFilter } from "#src/projects/repository/executor-client";
import { Route } from "#src/routes/route";

/** What moves, deletes or adds files as drafts: all or none, with the files that list them. */
@ApiTags("projects")
@UseFilters(ExecutorErrorFilter)
@Controller("projects/:projectId/repository")
export class DraftMovesController {
  constructor(
    @Inject(DraftMovesService) private readonly moves: DraftMovesService,
    @Inject(PiecesService) private readonly pieces: PiecesService,
  ) {}

  /**
   * Adds the database, the workflow engine or the signed-in users a branch lacks, as drafts, all or
   * none: what a new table, a new workflow or a route asks first (ADR 0025, ADR 0069).
   */
  @Route.post("pieces", { returns: { schema: addedPieceSchema, id: "AddedPiece" } })
  @OnTheDrafts()
  @ApiConflictResponse({
    description:
      "The branch is protected (branch_protected), a shared file was changed where the piece writes (file_exists), a draft was saved meanwhile (draft_changed), or the engine or the signed-in users have no API (invalid): nothing is saved",
    standardSchema: error,
  })
  addPiece(
    @Param({ schema: projectParamsSchema }) { projectId }: ProjectParams,
    @Body({ schema: addPieceSchema }) body: AddPiece,
  ) {
    return this.pieces.add(projectId, body);
  }

  /**
   * Moves or renames a file as drafts (F-deplacer), all or none: the file at `to` with the text
   * of `from`, which is deleted, and the imports the move breaks named again, as the editor wrote
   * them: its own, and those of the files that import it. The same move the other way undoes it.
   */
  @Route.post("drafts/move", {
    returns: { schema: movedDraftsSchema, id: "MovedDrafts", status: 200 },
  })
  @OnTheDrafts()
  @ApiConflictResponse({
    description:
      "The branch is the one of a protected environment (branch_protected), or the branch or a draft has a file at `to` (file_exists): nothing moves",
    standardSchema: error,
  })
  @ApiPayloadTooLargeResponse({
    description: "The file at `from` is binary and over the 2 MB a draft holds",
    standardSchema: error,
  })
  moveDraft(
    @Param({ schema: projectParamsSchema }) { projectId }: ProjectParams,
    @Body({ schema: moveDraftSchema.meta({ id: "MoveDraft" }) }) body: MoveDraft,
  ) {
    return this.moves.move(projectId, body);
  }

  /**
   * Deletes a file as a draft (F-deplacer), all or none: from the head of the branch, or, a file
   * only a draft adds, that draft given up; and the files that listed it, as the editor wrote them
   * again without it.
   */
  @Route.post("drafts/delete", {
    returns: { schema: deletedFileSchema, id: "DeletedFile", status: 200 },
  })
  @OnTheDrafts()
  @ApiConflictResponse({
    description: "The branch is the one of a protected environment (branch_protected)",
    standardSchema: error,
  })
  deleteRepositoryFile(
    @Param({ schema: projectParamsSchema }) { projectId }: ProjectParams,
    @Body({ schema: deleteFileSchema.meta({ id: "DeleteFile" }) }) body: DeleteFile,
  ) {
    return this.moves.deleteFile(projectId, body);
  }
}
