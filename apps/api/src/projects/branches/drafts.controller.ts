import { Body, Controller, Inject, Param, Query, Req, UseFilters } from "@nestjs/common";
import { ApiConflictResponse, ApiFailedDependencyResponse, ApiTags } from "@nestjs/swagger";
import {
  type AskedCommit,
  askedCommitSchema,
  type BranchQuery,
  committedSchema,
  type DraftRef,
  draftRefSchema,
  draftSchema,
  draftsSchema,
  elementIndexQuerySchema,
  goneDraftBranchesSchema,
  mergedDraftSchema,
  type ProjectParams,
  projectParamsSchema,
  type RebranchDrafts,
  rebranchDraftsSchema,
  rebranchedDraftsSchema,
  repositorySearchResultSchema,
  repositorySearchSchema,
  type SaveDraft,
  type SaveDrafts,
  saveDraftSchema,
  saveDraftsSchema,
  savedDraftsSchema,
  type SearchRepository,
} from "@repo/schemas";

import type { SignedInRequest } from "#src/accounts/signed-in.guard";
import { DraftsService } from "#src/projects/branches/drafts.service";
import { error, OnTheDrafts } from "#src/projects/branches/on-the-drafts";
import { Confirmations } from "#src/projects/confirmations/confirmations.service";
import { commitAuthorOf } from "#src/projects/repository/commit-author";
import { ExecutorErrorFilter } from "#src/projects/repository/executor-client";
import { Route } from "#src/routes/route";

/**
 * The drafts of the editor (ADR 0019): saved as they are typed, by branch and path; merged with
 * what the branch committed since; committed by the Changements dialog.
 */
@ApiTags("projects")
@UseFilters(ExecutorErrorFilter)
@Controller("projects/:projectId/repository")
export class DraftsController {
  constructor(
    @Inject(DraftsService) private readonly drafts: DraftsService,
    @Inject(Confirmations) private readonly confirmations: Confirmations,
  ) {}

  /** The drafts of a branch, without their text: what the explorer marks. */
  @Route.get("drafts", { returns: { schema: draftsSchema, id: "Drafts" } })
  @OnTheDrafts()
  listDrafts(
    @Param({ schema: projectParamsSchema }) { projectId }: ProjectParams,
    @Query({ schema: elementIndexQuerySchema }) query: BranchQuery,
  ) {
    return this.drafts.list(projectId, query.branch);
  }

  @Route.get("drafts/file", { returns: { schema: draftSchema, id: "Draft" } })
  @OnTheDrafts()
  readDraft(
    @Param({ schema: projectParamsSchema }) { projectId }: ProjectParams,
    @Query({ schema: draftRefSchema }) query: DraftRef,
    @Req() request: SignedInRequest,
  ) {
    return this.drafts.get(projectId, query.branch, query.path, request.account?.id);
  }

  @Route.put("drafts", { returns: { schema: draftSchema } })
  @OnTheDrafts()
  @ApiConflictResponse({
    description:
      "The branch is the one of a protected environment (branch_protected), or the draft the text was typed over was saved since (draft_changed)",
    standardSchema: error,
  })
  saveDraft(
    @Param({ schema: projectParamsSchema }) { projectId }: ProjectParams,
    @Body({ schema: saveDraftSchema }) body: SaveDraft,
    @Req() request: SignedInRequest,
  ) {
    return this.drafts.save(projectId, body, request.account?.id);
  }

  /** A new element and the files that list it, saved all or none (V3-nouvel-element). */
  @Route.put("drafts/batch", { returns: { schema: savedDraftsSchema, id: "SavedDrafts" } })
  @OnTheDrafts()
  @ApiConflictResponse({
    description:
      "The branch is the one of a protected environment (branch_protected), a file a draft creates is there already (file_exists), or a draft written over another one finds it saved since (draft_changed): nothing is saved",
    standardSchema: error,
  })
  saveDrafts(
    @Param({ schema: projectParamsSchema }) { projectId }: ProjectParams,
    @Body({ schema: saveDraftsSchema }) body: SaveDrafts,
  ) {
    return this.drafts.saveMany(projectId, body);
  }

  @Route.delete("drafts", { returns: { none: "Given up: the file is as the branch has it" } })
  @OnTheDrafts()
  async discardDraft(
    @Param({ schema: projectParamsSchema }) { projectId }: ProjectParams,
    @Query({ schema: draftRefSchema }) query: DraftRef,
  ) {
    await this.drafts.discard(projectId, query.branch, query.path);
  }

  /** The branches drafts are kept on that the repository no longer has (ADR 0019). */
  @Route.get("drafts/gone", {
    returns: { schema: goneDraftBranchesSchema, id: "GoneDraftBranches" },
  })
  @OnTheDrafts()
  listGoneDraftBranches(@Param({ schema: projectParamsSchema }) { projectId }: ProjectParams) {
    return this.drafts.gone(projectId);
  }

  /** Every draft of a branch moved to another one: « Déplacer vers… » of a branch that is gone. */
  @Route.post("drafts/rebranch", {
    returns: { schema: rebranchedDraftsSchema, id: "RebranchedDrafts", status: 200 },
  })
  @OnTheDrafts()
  @ApiConflictResponse({
    description:
      "The branch is the one of a protected environment (branch_protected), or has a draft of one of the files already (file_exists)",
    standardSchema: error,
  })
  rebranchDrafts(
    @Param({ schema: projectParamsSchema }) { projectId }: ProjectParams,
    @Body({ schema: rebranchDraftsSchema.meta({ id: "RebranchDrafts" }) }) body: RebranchDrafts,
  ) {
    return this.drafts.rebranch(projectId, body.from, body.to);
  }

  /** Every draft of a branch given up: « Abandonner » of a branch that is gone. */
  @Route.delete("drafts/branch", {
    returns: { none: "Given up: the branch has no draft any more" },
  })
  @OnTheDrafts()
  async discardBranchDrafts(
    @Param({ schema: projectParamsSchema }) { projectId }: ProjectParams,
    @Query({ schema: elementIndexQuerySchema }) query: BranchQuery,
  ) {
    await this.drafts.discardBranch(projectId, query.branch);
  }

  @Route.post("drafts/merge", {
    returns: { schema: mergedDraftSchema, id: "MergedDraft", status: 200 },
  })
  @OnTheDrafts()
  @ApiConflictResponse({ description: "The draft changed during the merge", standardSchema: error })
  mergeDraft(
    @Param({ schema: projectParamsSchema }) { projectId }: ProjectParams,
    @Body({ schema: draftRefSchema }) body: DraftRef,
  ) {
    return this.drafts.merge(projectId, body.branch, body.path);
  }

  /**
   * Searches the text files of a branch, each of its drafts in place of its file (Ctrl Maj F in
   * the editor): the lines that match, by file.
   */
  @Route.post("search", {
    access: "reader",
    returns: { schema: repositorySearchResultSchema, id: "RepositorySearchResult", status: 200 },
  })
  @OnTheDrafts()
  searchRepository(
    @Param({ schema: projectParamsSchema }) { projectId }: ProjectParams,
    @Body({ schema: repositorySearchSchema.meta({ id: "RepositorySearch" }) })
    body: SearchRepository,
  ) {
    return this.drafts.search(projectId, body);
  }

  /** Commits drafts of a branch signed by the account that commits, and pushes them. */
  @Route.post("commits", { returns: { schema: committedSchema, id: "Committed" } })
  @OnTheDrafts()
  @ApiConflictResponse({
    description: "A draft is behind its branch or holds conflicts, or the branch or remote moved",
    standardSchema: error,
  })
  @ApiFailedDependencyResponse({
    description: "The remote refused the push",
    standardSchema: error,
  })
  commitDrafts(
    @Param({ schema: projectParamsSchema }) { projectId }: ProjectParams,
    @Body({ schema: askedCommitSchema }) body: AskedCommit,
    @Req() request: SignedInRequest,
  ) {
    return this.confirmations.through(
      request,
      { projectId, ...body },
      {
        act: (by, key) =>
          this.drafts.commit(projectId, body, commitAuthorOf(by), {
            admin: by.account?.role === "admin",
            key,
          }),
        resultOf: ({ commit }) => ({ commit }),
      },
    );
  }
}
