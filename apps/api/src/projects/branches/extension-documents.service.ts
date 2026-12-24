import { Inject, Injectable } from "@nestjs/common";
import { documentProblem } from "@repo/extensions/screens";
import type { extensionDocumentSchema } from "@repo/schemas";
import type { z } from "zod";

import { DraftsService } from "#src/projects/branches/drafts.service";
import { ExtensionScreensService } from "#src/projects/branches/extension-screens.service";
import { ExecutorError } from "#src/projects/repository/executor-client";
import { RepositoryService } from "#src/projects/repository/repository.service";

/** The executor says "not found" with an `ExecutorError` and its `statusCode`, not a `status`. */
const isNotFound = (error: unknown) => error instanceof ExecutorError && error.statusCode === 404;

/**
 * What a screen writes (ADR 0090): a value into a document of its own extension, as a draft of the
 * branch. The path is made here from the extension and the file, never taken from the caller, and
 * only an extension whose screens the tool draws on this branch may write: a modified or unknown one
 * is refused, as it is hidden. The person's own rights apply, as to any draft.
 */
@Injectable()
export class ExtensionDocumentsService {
  constructor(
    @Inject(ExtensionScreensService) private readonly screens: ExtensionScreensService,
    @Inject(DraftsService) private readonly drafts: DraftsService,
    @Inject(RepositoryService) private readonly repositories: RepositoryService,
  ) {}

  async write(projectId: string, body: z.output<typeof extensionDocumentSchema>, account?: string) {
    const drawn = await this.screens.of(projectId, body.branch);
    if (!drawn.screens.some((each) => each.extension === body.extension)) {
      // As if it were not there: a screen the tool hides has no document to write.
      throw new ExecutorError(
        404,
        "not_found",
        `The screens of ${body.extension} are not shown on ${body.branch}`,
      );
    }
    // An extension that declares documents writes only those, within their size; one that declares
    // none keeps any plain file of its data folder.
    const declared = drawn.documents.find(
      (each) => each.extension === body.extension,
    )?.declarations;
    const declaration = declared?.find((each) => each.file === body.file);
    if (declared && declared.length > 0 && !declaration) {
      throw new ExecutorError(
        400,
        "invalid",
        `${body.file} is not a document of ${body.extension}`,
      );
    }
    const problem = documentProblem(body.value, declaration?.maxBytes);
    if (problem) {
      throw new ExecutorError(400, "invalid", problem);
    }
    const path = `packages/${body.extension}/data/${body.file}`;
    const content = `${JSON.stringify(body.value, null, 2)}\n`;
    return this.writeFile(projectId, body.branch, path, content, account, body);
  }

  /** The paths of the files of the branch at its head. */
  async pathsOf(projectId: string, branch: string) {
    return (await this.repositories.fileList(projectId, branch)).paths;
  }

  /** A file of a package as a draft of the branch, from what it is now: its draft, else its head. */
  async writeFile(
    projectId: string,
    branch: string,
    path: string,
    content: string,
    account?: string,
    {
      previous: read,
      baseSha: readSha,
    }: { previous?: string | null; baseSha?: string | null } = {},
  ) {
    // What the document is now, as the editor shows it: its draft, else the file of the branch.
    const current = await this.drafts.get(projectId, branch, path).then(
      (draft) => ({
        base: draft.base,
        baseSha: draft.baseSha,
        // Read before this draft was saved: the save refuses it. A draft that deletes the file
        // shows none to read.
        previous:
          read === undefined || (read === null && draft.content === null) ? draft.updatedAt : read,
      }),
      async (error) => {
        if (!isNotFound(error)) throw error;
        // The draft the screen read was committed or given up since: what is there now may differ.
        if (typeof read === "string") {
          throw new ExecutorError(
            409,
            "draft_changed",
            `The draft of ${path} on ${branch} is gone`,
          );
        }
        const file = await this.repositories.file(projectId, branch, path).catch((failed) => {
          if (!isNotFound(failed)) throw failed;
          return undefined;
        });
        // Committed by another since the screen read the branch.
        if (read === null && readSha !== undefined && (file?.sha ?? null) !== readSha) {
          throw new ExecutorError(409, "draft_changed", `${path} on ${branch} changed since`);
        }
        if (file) return { base: file.commit, baseSha: file.sha, previous: null };
        const { head } = await this.drafts.list(projectId, branch);
        return { base: head, baseSha: null, previous: null };
      },
    );
    const saved = await this.drafts.save(
      projectId,
      { branch, path, content, encoding: "utf-8", renames: [], ...current },
      account,
    );
    return { path: saved.path, updatedAt: saved.updatedAt };
  }
}
