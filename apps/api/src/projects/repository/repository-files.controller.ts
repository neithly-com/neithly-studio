import {
  Body,
  Controller,
  Get,
  Headers,
  Inject,
  Param,
  Query,
  Res,
  StreamableFile,
  UseFilters,
} from "@nestjs/common";
import {
  ApiOkResponse,
  ApiPayloadTooLargeResponse,
  ApiProduces,
  ApiResponse,
  ApiTags,
} from "@nestjs/swagger";
import {
  type CommitDatesQuery,
  commitDatesQuerySchema,
  commitDatesSchema,
  type ElementIndexReadQuery,
  elementIndexQuerySchema,
  elementIndexReadQuerySchema,
  elementIndexSchema,
  type BranchQuery,
  type FormatFile,
  formatFileSchema,
  formattedFileSchema,
  type ProjectParams,
  projectParamsSchema,
  type RepositoryArchiveQuery,
  repositoryArchiveQuerySchema,
  type RepositoryFileQuery,
  repositoryFileQuerySchema,
  repositoryFileSchema,
  repositoryFilesSchema,
  type RepositoryPathQuery,
  repositoryPathQuerySchema,
  type RepositoryRawQuery,
  repositoryRawQuerySchema,
  repositoryTreeSchema,
  type VersionHistoryQuery,
  versionHistoryQuerySchema,
  versionHistorySchema,
  type VersionSourceQuery,
  versionSourceQuerySchema,
  versionSourceSchema,
} from "@repo/schemas";

import { ExecutorErrorFilter } from "#src/projects/repository/executor-client";
import { error, OnTheRepository } from "#src/projects/repository/on-the-repository";
import { RepositoryService } from "#src/projects/repository/repository.service";
import { Route } from "#src/routes/route";

/**
 * The type an image of a branch is served as, by its extension, to show it: none that can run a
 * script, as SVG can. Any other file is served as bytes to save.
 */
const IMAGE_TYPES = new Map([
  ["png", "image/png"],
  ["jpg", "image/jpeg"],
  ["jpeg", "image/jpeg"],
  ["gif", "image/gif"],
  ["webp", "image/webp"],
  ["avif", "image/avif"],
  ["bmp", "image/bmp"],
  ["ico", "image/x-icon"],
]);

/** What the route of the bytes sets on its answer: no more of Express than that. */
interface RawAnswer {
  setHeader(name: string, value: string): unknown;
  status(code: number): unknown;
}

/** `Content-Disposition` with a file's name: plain ASCII for old readers, UTF-8 for the others. */
function disposition(kind: "inline" | "attachment", name: string) {
  const ascii = name.replace(/[^\x20-\x7e]|["\\]/g, "_");
  return `${kind}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

/** The folders, files and history of a branch of the repository of a project. */
@ApiTags("projects")
@UseFilters(ExecutorErrorFilter)
@Controller("projects/:projectId/repository")
export class RepositoryFilesController {
  constructor(@Inject(RepositoryService) private readonly repositories: RepositoryService) {}

  @Route.get("tree", { returns: { schema: repositoryTreeSchema, id: "RepositoryTree" } })
  @OnTheRepository()
  readRepositoryTree(
    @Param({ schema: projectParamsSchema }) { projectId }: ProjectParams,
    @Query({ schema: repositoryPathQuerySchema }) query: RepositoryPathQuery,
  ) {
    return this.repositories.tree(projectId, query.branch, query.path);
  }

  /** The paths of every file of a branch, never under node_modules: what Ctrl K finds. */
  @Route.get("files", { returns: { schema: repositoryFilesSchema, id: "RepositoryFiles" } })
  @OnTheRepository()
  readRepositoryFiles(
    @Param({ schema: projectParamsSchema }) { projectId }: ProjectParams,
    @Query({ schema: elementIndexQuerySchema }) query: BranchQuery,
  ) {
    return this.repositories.fileList(projectId, query.branch);
  }

  @Route.get("index", { returns: { schema: elementIndexSchema, id: "ElementIndex" } })
  @OnTheRepository()
  readElementIndex(
    @Param({ schema: projectParamsSchema }) { projectId }: ProjectParams,
    @Query({ schema: elementIndexReadQuerySchema }) query: ElementIndexReadQuery,
  ) {
    return this.repositories.index(projectId, query.branch, query.drafts === "true");
  }

  /**
   * When the commits were made, by full sha: those the repository lacks (a commit an environment
   * runs that never reached it) are left out. For the date of what each environment runs.
   */
  @Route.get("commit-dates", { returns: { schema: commitDatesSchema, id: "CommitDates" } })
  @OnTheRepository()
  readCommitDates(
    @Param({ schema: projectParamsSchema }) { projectId }: ProjectParams,
    @Query({ schema: commitDatesQuerySchema }) query: CommitDatesQuery,
  ) {
    return this.repositories.commitDates(projectId, query.shas);
  }

  /**
   * When each version of a workflow started on the branch, its commit and why (ADR 0022). 404
   * when the branch has no such workflow.
   */
  @Route.get("version-history", {
    returns: { schema: versionHistorySchema, id: "VersionHistory" },
  })
  @OnTheRepository()
  readVersionHistory(
    @Param({ schema: projectParamsSchema }) { projectId }: ProjectParams,
    @Query({ schema: versionHistoryQuerySchema }) query: VersionHistoryQuery,
  ) {
    return this.repositories.versionHistory(projectId, query.branch, query.slug);
  }

  /**
   * Where the code of a version of a workflow is (ADR 0022): in the branch, or in the newest
   * commit that has it, for the console to restore it for the runs it blocks. 404 when no commit
   * of the branch's history has it.
   */
  @Route.get("version-source", { returns: { schema: versionSourceSchema, id: "VersionSource" } })
  @OnTheRepository()
  readVersionSource(
    @Param({ schema: projectParamsSchema }) { projectId }: ProjectParams,
    @Query({ schema: versionSourceQuerySchema }) query: VersionSourceQuery,
  ) {
    return this.repositories.versionSource(projectId, query.branch, query.slug, query.version);
  }

  @Route.get("file", { returns: { schema: repositoryFileSchema, id: "RepositoryFile" } })
  @OnTheRepository()
  readRepositoryFile(
    @Param({ schema: projectParamsSchema }) { projectId }: ProjectParams,
    @Query({ schema: repositoryFileQuerySchema }) query: RepositoryFileQuery,
  ) {
    return this.repositories.file(projectId, query.branch, query.path, query.commit);
  }

  /**
   * The bytes of a file of a branch, whatever they hold (V3-fichier-ordinaire): an image the
   * console shows, a file it downloads. Its blob is its ETag: an image shown again is not sent
   * again. Bytes of a user's repository are never run by the page: no type is guessed from them
   * (nosniff), an image is one of `IMAGE_TYPES`, anything else is a file to save, and the
   * sandbox of its CSP holds a page opened at its address.
   *
   * Not a `Route`: its 200 is bytes with a binary schema, which `Route` does not write.
   */
  @Get("raw")
  @OnTheRepository()
  @ApiProduces("application/octet-stream", ...new Set(IMAGE_TYPES.values()))
  @ApiOkResponse({
    description: "The bytes of the file",
    schema: { type: "string", format: "binary" },
  })
  @ApiResponse({ status: 304, description: "The browser has these bytes already (its ETag)" })
  @ApiPayloadTooLargeResponse({ description: "A file over 20 MB", standardSchema: error })
  async readRepositoryRaw(
    @Param({ schema: projectParamsSchema }) { projectId }: ProjectParams,
    @Query({ schema: repositoryRawQuerySchema }) query: RepositoryRawQuery,
    @Headers("if-none-match") seen: string | undefined,
    @Res({ passthrough: true }) answer: RawAnswer,
  ) {
    const raw = await this.repositories.raw(projectId, query.branch, query.path);
    const etag = `"${raw.sha}"`;
    answer.setHeader("ETag", etag);
    answer.setHeader("Cache-Control", "private, no-cache");
    answer.setHeader("X-Content-Type-Options", "nosniff");
    answer.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
    if (seen?.split(",").some((tag) => tag.trim().replace(/^W\//, "") === etag)) {
      answer.status(304);
      return undefined;
    }
    const name = raw.path.slice(raw.path.lastIndexOf("/") + 1);
    const type = IMAGE_TYPES.get(name.slice(name.lastIndexOf(".") + 1).toLowerCase());
    return new StreamableFile(raw.bytes, {
      type: type ?? "application/octet-stream",
      disposition: disposition(
        type && query.download === undefined ? "inline" : "attachment",
        name,
      ),
      length: raw.bytes.length,
    });
  }

  /**
   * The committed files of a branch as a zip (« Télécharger le code »): the code of a project with
   * no remote, which no clone can get. Its drafts are not in it: they are not committed yet.
   *
   * Not a `Route`, for the same reason as `raw`.
   */
  @Get("archive")
  @OnTheRepository()
  @ApiProduces("application/zip")
  @ApiOkResponse({
    description:
      "The zip of the branch, its files in a folder named for the project and the branch",
    schema: { type: "string", format: "binary" },
  })
  @ApiPayloadTooLargeResponse({ description: "An archive over 50 MB", standardSchema: error })
  async readRepositoryArchive(
    @Param({ schema: projectParamsSchema }) { projectId }: ProjectParams,
    @Query({ schema: repositoryArchiveQuerySchema }) query: RepositoryArchiveQuery,
    @Res({ passthrough: true }) answer: RawAnswer,
  ) {
    const archive = await this.repositories.archive(projectId, query.branch);
    // Its head moves with each commit: nothing keeps an older one.
    answer.setHeader("Cache-Control", "private, no-store");
    answer.setHeader("X-Content-Type-Options", "nosniff");
    return new StreamableFile(archive.bytes, {
      type: "application/zip",
      disposition: disposition("attachment", `${archive.name}.zip`),
      length: archive.bytes.length,
    });
  }

  /** A file of the editor as its project's formatter leaves it, after a visual edit (ADR 0019). */
  @Route.post("format", {
    access: "reader",
    returns: { schema: formattedFileSchema, id: "FormattedFile", status: 200 },
  })
  @OnTheRepository()
  formatRepositoryFile(
    @Param({ schema: projectParamsSchema }) { projectId }: ProjectParams,
    @Body({ schema: formatFileSchema }) body: FormatFile,
  ) {
    return this.repositories.format(projectId, body);
  }
}
