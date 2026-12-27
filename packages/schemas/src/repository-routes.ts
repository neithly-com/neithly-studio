import type { z } from "zod";

import {
  elementIndexQuerySchema,
  elementIndexReadQuerySchema,
  versionHistoryQuerySchema,
  versionSourceQuerySchema,
} from "./element-index";
import {
  addPieceSchema,
  branchPairSchema,
  branchProtectionQuerySchema,
  commitDatesQuerySchema,
  commitDraftsSchema,
  createRepositorySchema,
  deleteBranchSchema,
  deployDevSchema,
  deleteFileSchema,
  draftRefSchema,
  formatFileSchema,
  mergeMergeRequestSchema,
  moveDraftSchema,
  newBranchSchema,
  rebranchDraftsSchema,
  recoverHistorySchema,
  remoteSchema,
  replaceTokenSchema,
  repositoryArchiveQuerySchema,
  repositoryFileQuerySchema,
  repositoryHostChoiceSchema,
  repositoryPathQuerySchema,
  repositoryRawQuerySchema,
  repositorySearchSchema,
  resolveConflictsSchema,
  saveDraftSchema,
  saveDraftsSchema,
  startLockfileSchema,
  startMigrationsSchema,
  toolCodeConflictQuerySchema,
  updateToolCodeSchema,
} from "./repository";

// What a route of the repository of a project reads in its query and its body, by name.

export type CreateRepository = z.output<typeof createRepositorySchema>;
export type LinkRemote = z.output<typeof remoteSchema>;
export type ReplaceToken = z.output<typeof replaceTokenSchema>;
export type RepositoryHostChoice = z.output<typeof repositoryHostChoiceSchema>;
export type RecoverHistory = z.output<typeof recoverHistorySchema>;
export type NewBranch = z.output<typeof newBranchSchema>;
export type DeleteBranch = z.output<typeof deleteBranchSchema>;
export type UpdateToolCode = z.output<typeof updateToolCodeSchema>;
export type FormatFile = z.output<typeof formatFileSchema>;

/** A branch, named in the query. */
export type BranchQuery = z.output<typeof elementIndexQuerySchema>;
export type BranchProtectionQuery = z.output<typeof branchProtectionQuerySchema>;
export type ToolCodeConflictQuery = z.output<typeof toolCodeConflictQuerySchema>;
export type RepositoryPathQuery = z.output<typeof repositoryPathQuerySchema>;
export type ElementIndexReadQuery = z.output<typeof elementIndexReadQuerySchema>;
export type CommitDatesQuery = z.output<typeof commitDatesQuerySchema>;
export type VersionHistoryQuery = z.output<typeof versionHistoryQuerySchema>;
export type VersionSourceQuery = z.output<typeof versionSourceQuerySchema>;
export type RepositoryFileQuery = z.output<typeof repositoryFileQuerySchema>;
export type RepositoryRawQuery = z.output<typeof repositoryRawQuerySchema>;
export type RepositoryArchiveQuery = z.output<typeof repositoryArchiveQuerySchema>;

// The drafts of the editor.
export type DraftRef = z.output<typeof draftRefSchema>;
export type SaveDraft = z.output<typeof saveDraftSchema>;
export type SaveDrafts = z.output<typeof saveDraftsSchema>;
export type MoveDraft = z.output<typeof moveDraftSchema>;
export type DeleteFile = z.output<typeof deleteFileSchema>;
export type RebranchDrafts = z.output<typeof rebranchDraftsSchema>;
export type CommitDrafts = z.output<typeof commitDraftsSchema>;
export type SearchRepository = z.output<typeof repositorySearchSchema>;
export type StartMigrations = z.output<typeof startMigrationsSchema>;
export type StartLockfile = z.output<typeof startLockfileSchema>;
export type AddPiece = z.output<typeof addPieceSchema>;

// The merge of a branch into another.
export type BranchPair = z.output<typeof branchPairSchema>;
export type ResolveConflicts = z.output<typeof resolveConflictsSchema>;
export type MergeRequestBody = z.output<typeof mergeMergeRequestSchema>;
export type DeployDev = z.output<typeof deployDevSchema>;
