import { Body, Controller, Inject, Param, UseFilters } from "@nestjs/common";
import { ApiConflictResponse, ApiNotFoundResponse, ApiTags } from "@nestjs/swagger";
import {
  commitConventionSchema,
  createdBranchSchema,
  type CommitConvention,
  type CreateRepository,
  createRepositorySchema,
  type LinkRemote,
  type ProjectParams,
  projectParamsSchema,
  type RecoverHistory,
  recoverHistorySchema,
  remoteSchema,
  type ReplaceToken,
  replaceTokenSchema,
  repositoryConnectionSchema,
  type RepositoryHostChoice,
  repositoryHostChoiceSchema,
  repositoryRemoteStateSchema,
  repositorySchema,
} from "@repo/schemas";

import { DevService } from "#src/projects/dev/dev.service";
import { ExecutorErrorFilter } from "#src/projects/repository/executor-client";
import { error, OnTheRepository } from "#src/projects/repository/on-the-repository";
import { RepositoryService } from "#src/projects/repository/repository.service";
import { Route } from "#src/routes/route";

/**
 * The git repository of a project, held by the executor (ADR 0020): created from scratch or from
 * a remote, linked to a remote later, fetched. Its branches, folders and files are in the
 * controllers beside this one.
 */
@ApiTags("projects")
@UseFilters(ExecutorErrorFilter)
@Controller("projects/:projectId/repository")
export class RepositoryController {
  constructor(
    @Inject(RepositoryService) private readonly repositories: RepositoryService,
    @Inject(DevService) private readonly dev: DevService,
  ) {}

  /** Its address and token hint, and its branches as the executor holds them (null if down). */
  @Route.get(undefined, { returns: { schema: repositorySchema, id: "Repository" } })
  @OnTheRepository()
  getRepository(@Param({ schema: projectParamsSchema }) { projectId }: ProjectParams) {
    return this.repositories.get(projectId);
  }

  @Route.put(undefined, { returns: { schema: repositorySchema, status: 201 } })
  @OnTheRepository()
  @ApiConflictResponse({
    description: "The project has a repository already, or the remote given is not empty",
    standardSchema: error,
  })
  async createRepository(
    @Param({ schema: projectParamsSchema }) { projectId }: ProjectParams,
    @Body({ schema: createRepositorySchema }) body: CreateRepository,
  ) {
    const repository = await this.repositories.create(projectId, body);
    await this.dev.afterRepository(projectId);
    return repository;
  }

  @Route.put("remote", { returns: { schema: repositorySchema } })
  @OnTheRepository()
  @ApiConflictResponse({
    description: "The project has a remote already, or the remote given is not empty",
    standardSchema: error,
  })
  linkRemote(
    @Param({ schema: projectParamsSchema }) { projectId }: ProjectParams,
    @Body({ schema: remoteSchema }) body: LinkRemote,
  ) {
    return this.repositories.linkRemote(projectId, body);
  }

  @Route.delete("remote", { returns: { schema: repositorySchema } })
  @OnTheRepository()
  @ApiConflictResponse({ description: "The project has no remote", standardSchema: error })
  unlinkRemote(@Param({ schema: projectParamsSchema }) { projectId }: ProjectParams) {
    return this.repositories.unlinkRemote(projectId);
  }

  /** A new token, kept once a fetch with it went through. */
  @Route.put("token", { returns: { schema: repositorySchema } })
  @OnTheRepository()
  @ApiConflictResponse({ description: "The project has no remote", standardSchema: error })
  async replaceRepositoryToken(
    @Param({ schema: projectParamsSchema }) { projectId }: ProjectParams,
    @Body({ schema: replaceTokenSchema }) body: ReplaceToken,
  ) {
    const repository = await this.repositories.replaceToken(projectId, body.token);
    // The new token fetched the remote, as a fetch does: Dev deploys again when it moved its branch.
    const { workspace } = repository;
    if (workspace) {
      this.dev.inBackground(projectId, () => this.dev.afterFetch(projectId, workspace));
    }
    return repository;
  }

  /**
   * What serves its remote (ADR 0029), chosen by hand, or recognized again (`auto`) from its
   * address or by asking its API with the token.
   */
  @Route.put("host", { returns: { schema: repositorySchema } })
  @OnTheRepository()
  @ApiConflictResponse({ description: "The project has no remote", standardSchema: error })
  setRepositoryHost(
    @Param({ schema: projectParamsSchema }) { projectId }: ProjectParams,
    @Body({ schema: repositoryHostChoiceSchema }) body: RepositoryHostChoice,
  ) {
    return this.repositories.setHost(projectId, body);
  }

  /** The convention the titles of its commits follow (ADR 0020), held at each commit. */
  @Route.put("commit-convention", { returns: { schema: repositorySchema } })
  @OnTheRepository()
  @ApiNotFoundResponse({ description: "The project has no repository yet", standardSchema: error })
  setCommitConvention(
    @Param({ schema: projectParamsSchema }) { projectId }: ProjectParams,
    @Body({ schema: commitConventionSchema }) body: CommitConvention,
  ) {
    return this.repositories.setCommitConvention(projectId, body);
  }

  /** The commits the remote has that the project does not, by branch: kept for a minute. */
  @Route.get("remote-state", {
    returns: { schema: repositoryRemoteStateSchema, id: "RepositoryRemoteState" },
  })
  @OnTheRepository()
  readRepositoryRemoteState(@Param({ schema: projectParamsSchema }) { projectId }: ProjectParams) {
    return this.repositories.remoteState(projectId);
  }

  /** Whether the remote answers with the token kept, asked now. */
  @Route.get("connection", {
    returns: { schema: repositoryConnectionSchema, id: "RepositoryConnection" },
  })
  @OnTheRepository()
  @ApiConflictResponse({ description: "The project has no remote", standardSchema: error })
  readRepositoryConnection(@Param({ schema: projectParamsSchema }) { projectId }: ProjectParams) {
    return this.repositories.connection(projectId);
  }

  @Route.post("fetch", { returns: { schema: repositorySchema, status: 200 } })
  @OnTheRepository()
  @ApiConflictResponse({ description: "The project has no remote", standardSchema: error })
  async fetchRepository(@Param({ schema: projectParamsSchema }) { projectId }: ProjectParams) {
    const repository = await this.repositories.fetch(projectId);
    // Dev deploys again when the fetch moved its branch.
    const { workspace } = repository;
    if (workspace) {
      this.dev.inBackground(projectId, () => this.dev.afterFetch(projectId, workspace));
    }
    return repository;
  }

  /** Brings a history kept by a fetch (a rewritten remote) back as a branch, on the remote too. */
  @Route.post("kept-histories", {
    returns: { schema: createdBranchSchema, id: "RecoveredBranch" },
  })
  @OnTheRepository()
  @ApiConflictResponse({ description: "The branch exists already", standardSchema: error })
  recoverKeptHistory(
    @Param({ schema: projectParamsSchema }) { projectId }: ProjectParams,
    @Body({ schema: recoverHistorySchema }) body: RecoverHistory,
  ) {
    return this.repositories.recoverHistory(projectId, body);
  }
}
