import { readFile } from "node:fs/promises";

import { Inject, Injectable, Logger } from "@nestjs/common";
import { screensOfBranch } from "@repo/extensions/screens-of-branch";
import { type RegistryVerdict, verifyRegistry } from "@repo/extensions/signature";
import type { ExtensionScreens } from "@repo/schemas";

import { ENV, type ApiEnv } from "#src/env";
import { DraftsService } from "#src/projects/branches/drafts.service";
import { RepositoryService } from "#src/projects/repository/repository.service";

/**
 * The screens of the extensions of a branch (ADR 0090): its files at its head, with its changes
 * over them, since an extension that is only added to the changes already shows its screens. The
 * registry that says which extensions are official is read and checked here, on each read.
 */
@Injectable()
export class ExtensionScreensService {
  private readonly logger = new Logger(ExtensionScreensService.name);
  /** The highest sequence of a registry this instance has accepted: an older one is a replay. */
  private lastSequence = 0;

  constructor(
    @Inject(ENV) private readonly env: ApiEnv,
    @Inject(RepositoryService) private readonly repositories: RepositoryService,
    @Inject(DraftsService) private readonly drafts: DraftsService,
  ) {}

  /** The registry the instance holds, null when it has none or when it does not check out. */
  private async registry(): Promise<Extract<RegistryVerdict, { ok: true }> | null> {
    const { EXTENSION_REGISTRY_FILE: file, EXTENSION_REGISTRY_KEY: publicKey } = this.env;
    if (!file || !publicKey) return null;
    try {
      const held = JSON.parse(await readFile(file, "utf8")) as {
        payload?: unknown;
        signature?: unknown;
      };
      if (typeof held.payload !== "string" || typeof held.signature !== "string") return null;
      const verdict = await verifyRegistry({
        payload: held.payload,
        signature: held.signature,
        publicKey,
        lastSequence: this.lastSequence,
        now: new Date(),
      });
      if (!verdict.ok) {
        this.logger.warn(`The registry of official extensions is refused: ${verdict.reason}`);
        return null;
      }
      this.lastSequence = Math.max(this.lastSequence, verdict.registry.sequence);
      return verdict;
    } catch (error) {
      this.logger.warn(`The registry of official extensions cannot be read: ${String(error)}`);
      return null;
    }
  }

  /**
   * The hash of each signed file of a version, by its path in the package: what the registry says
   * the official version is. Undefined where the instance has no valid registry or it does not know
   * that version.
   */
  async officialFiles(extension: string, version: string) {
    const verdict = await this.registry();
    if (!verdict || verdict.registry.revoked.some((one) => one === extension)) return undefined;
    return verdict.registry.extensions[extension]?.versions[version]?.screens;
  }

  async of(projectId: string, branch: string): Promise<ExtensionScreens> {
    const [files, changes, verdict] = await Promise.all([
      this.repositories.fileList(projectId, branch),
      this.drafts.list(projectId, branch),
      this.registry(),
    ]);
    const changed = new Map(changes.drafts.map((draft) => [draft.path, draft.kind]));
    const paths = [
      ...files.paths.filter((path) => changed.get(path) !== "deleted"),
      ...changes.drafts
        .filter((draft) => draft.kind === "added" && !files.paths.includes(draft.path))
        .map((draft) => draft.path),
    ];
    const read = async (path: string) => {
      if (changed.has(path)) {
        const draft = await this.drafts.get(projectId, branch, path);
        return draft.encoding === "utf-8" ? (draft.content ?? undefined) : undefined;
      }
      const file = await this.repositories.file(projectId, branch, path).catch(() => undefined);
      return file?.content ?? undefined;
    };
    const found = await screensOfBranch({
      paths,
      read,
      verdict,
      mode: this.env.EXTENSION_SCREENS,
    });
    return {
      branch,
      screens: found.screens.map(({ extension, screen }) => ({ extension, screen })),
      hidden: found.hidden,
      problems: found.problems,
      locales: found.locales,
      documents: found.documents,
      stale: found.stale,
    };
  }
}
