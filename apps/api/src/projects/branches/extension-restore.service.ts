import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join, resolve, sep } from "node:path";

import { Inject, Injectable } from "@nestjs/common";
import { ExtensionStore } from "@repo/extensions/store";
import type { restoreExtensionSchema } from "@repo/schemas";
import type { z } from "zod";

import { DraftsService } from "#src/projects/branches/drafts.service";
import { ExtensionDocumentsService } from "#src/projects/branches/extension-documents.service";
import { ExtensionScreensService } from "#src/projects/branches/extension-screens.service";
import { ExecutorError } from "#src/projects/repository/executor-client";

/** The files a screen is made of, found by their end: what the registry signs, and no more. */
const SIGNED = /(\.screen\.json|\.document\.json|^locales\/[a-z]{2}\.json)$/;

/**
 * «Restore the official version» (ADR 0090): an extension whose screens the tool hides because
 * they no longer match what was signed gets the files of the official version back, as changes of
 * the branch, never a commit. The files come from the copy the tool holds of that version (the
 * store of the instance), and only if each one is what the registry signs: the registry decides
 * what is official, the store only carries the bytes. Files the official version does not have are
 * marked deleted.
 */
@Injectable()
export class ExtensionRestoreService {
  constructor(
    @Inject(ExtensionScreensService) private readonly screens: ExtensionScreensService,
    @Inject(ExtensionDocumentsService) private readonly documents: ExtensionDocumentsService,
    @Inject(DraftsService) private readonly drafts: DraftsService,
    @Inject(ExtensionStore) private readonly store: ExtensionStore,
  ) {}

  async restore(
    projectId: string,
    body: z.output<typeof restoreExtensionSchema>,
    account?: string,
  ) {
    const drawn = await this.screens.of(projectId, body.branch);
    const hidden = drawn.hidden.find((one) => one.extension === body.extension);
    // Only what the tool hides for being changed can be put back: nothing to restore otherwise.
    if (!hidden || (hidden.reason !== "modified" && hidden.reason !== "extra_file")) {
      throw new ExecutorError(
        404,
        "not_found",
        `${body.extension} is not hidden on ${body.branch} for having been changed`,
      );
    }
    const signed = await this.screens.officialFiles(body.extension, hidden.version);
    const held = this.store
      .read()
      .extensions.find(
        (one) => one.extension.key === body.extension && one.extension.version === hidden.version,
      );
    if (!signed || !held) {
      throw new ExecutorError(
        404,
        "not_found",
        `The tool holds no official copy of ${body.extension} ${hidden.version}`,
      );
    }
    const folder = resolve(held.folder);
    const files: { path: string; content: string }[] = [];
    for (const [relative, expected] of Object.entries(signed)) {
      const at = resolve(join(folder, relative));
      // A path the registry names stays inside the copy: never a file elsewhere on the machine.
      if (!at.startsWith(folder + sep)) {
        throw new ExecutorError(400, "invalid", `${relative} is outside the extension`);
      }
      const content = await readFile(at, "utf8").catch(() => undefined);
      if (
        content === undefined ||
        createHash("sha256").update(content).digest("hex") !== expected
      ) {
        throw new ExecutorError(
          404,
          "not_found",
          `The copy the tool holds of ${body.extension} ${hidden.version} is not the signed one`,
        );
      }
      files.push({ path: `packages/${body.extension}/${relative}`, content });
    }
    const written: string[] = [];
    for (const file of files) {
      await this.documents.writeFile(projectId, body.branch, file.path, file.content, account);
      written.push(file.path);
    }
    // What the official version does not have goes: the files that made the extension «extra».
    const prefix = `packages/${body.extension}/`;
    const extra = (await this.branchPaths(projectId, body.branch)).filter(
      (path) =>
        path.startsWith(prefix) &&
        SIGNED.test(path.slice(prefix.length)) &&
        !(path.slice(prefix.length) in signed),
    );
    const deleted: string[] = [];
    for (const path of extra) {
      await this.drafts.deleteFile(projectId, {
        branch: body.branch,
        path,
        rewrites: [],
        deletes: [],
      });
      deleted.push(path);
    }
    return { written, deleted };
  }

  private async branchPaths(projectId: string, branch: string) {
    const changes = await this.drafts.list(projectId, branch);
    const files = await this.documents.pathsOf(projectId, branch);
    const deleted = new Set(
      changes.drafts.filter((draft) => draft.kind === "deleted").map((draft) => draft.path),
    );
    return [
      ...files.filter((path) => !deleted.has(path)),
      ...changes.drafts
        .filter((draft) => draft.kind === "added" && !files.includes(draft.path))
        .map((draft) => draft.path),
    ];
  }
}
