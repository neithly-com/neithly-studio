import { Inject, Injectable, Logger } from "@nestjs/common";

import { messageOf } from "#src/projects/background";
import { DraftsService } from "#src/projects/branches/drafts.service";
import type { ReadShown } from "#src/projects/branches/shown-files";
import { ExecutorError } from "#src/projects/repository/executor-client";
import { isIgnored } from "#src/projects/repository/ignored-paths";
import { RepositoryService } from "#src/projects/repository/repository.service";

/** What a commit of the tool formats (`isFormatted` of the repository service, which also leaves out the lockfile). */
const FORMATTED = /\.([cm]?[tj]sx?|json[c5]?|s?css|less|html|vue|md|ya?ml|toml|graphql|gql)$/;

/** A branch as the editor showed it at one moment. */
type Shown = { head: string; read: ReadShown };

/** How the tool changes a branch: as drafts the developer reads and commits (ADR 0091). */
@Injectable()
export class BranchChanges {
  private readonly logger = new Logger(BranchChanges.name);

  constructor(
    @Inject(RepositoryService) private readonly repositories: RepositoryService,
    @Inject(DraftsService) private readonly drafts: DraftsService,
  ) {}

  /**
   * Writes changes as the drafts of a branch, all or none. `read` is the branch as the changes were
   * worked out from, never a later one: a draft saved since refuses them all (#1709). A file only a
   * draft has is given up when the change deletes it.
   */
  async toDrafts(
    projectId: string,
    branch: string,
    { head, read }: Shown,
    formatted: { path: string; content: string | null }[],
  ) {
    const drafts: {
      path: string;
      content: string | null;
      base: string;
      baseSha: string | null;
      previous?: string | null;
    }[] = [];
    const givenUp: { path: string; previous: string | null }[] = [];
    for (const change of formatted) {
      const now = await read(change.path);
      if (change.content === null) {
        if (now === undefined) continue;
        if (now.baseSha === null) givenUp.push({ path: change.path, previous: now.previous });
        else drafts.push({ ...now, path: change.path, content: null });
      } else if (now === undefined) {
        drafts.push({ path: change.path, content: change.content, base: head, baseSha: null });
      } else if (now.content !== change.content) {
        drafts.push({ ...now, path: change.path, content: change.content });
      }
    }
    if (drafts.length === 0 && givenUp.length === 0) return [];
    await this.drafts.saveMany(projectId, { branch, drafts, remove: givenUp });
    return [...drafts, ...givenUp].map((draft) => draft.path).toSorted();
  }

  /**
   * The two versions an update compares with the person's file, as the project's formatter writes
   * them. The tool committed the file formatted, so merging the author's old and new versions as they
   * were written makes every line the formatter moved a change of the person's, and a conflict wherever
   * the update touches it. Formatted the same way, a file nobody edited equals its old version and
   * takes the new one; what the person changed, and a real conflict, stay what they are. Both are
   * formatted or neither: one the formatter refuses (syntax, settings, a file it does not read or
   * leaves out) leaves the merge as it was.
   */
  async formatForMerge<Merge extends { path: string; ancestor: string; theirs: string }>(
    projectId: string,
    branch: string,
    merge: Merge,
  ): Promise<Merge> {
    if (!FORMATTED.test(merge.path)) return merge;
    try {
      const { ignored } = await this.repositories.formatSettings(projectId, branch);
      if (isIgnored(merge.path, ignored)) return merge;
      const format = (content: string) =>
        this.repositories.format(projectId, { branch, path: merge.path, content });
      const [ancestor, theirs] = await Promise.all([format(merge.ancestor), format(merge.theirs)]);
      return { ...merge, ancestor: ancestor.content, theirs: theirs.content };
    } catch (error) {
      // Refused, the code cannot be formatted; else the executor failed.
      if (!(error instanceof ExecutorError && error.statusCode < 500)) {
        this.logger.warn(`${merge.path} is merged as written: ${messageOf(error)}`);
      }
      return merge;
    }
  }

  /** The changes that make a difference to `branch`: the content as the editor formats it. */
  async changed(
    projectId: string,
    branch: string,
    changes: { path: string; content: string | null }[],
    reader: (path: string) => Promise<string | undefined>,
  ) {
    const formatted = await this.formatted(projectId, branch, changes);
    const current = await Promise.all(formatted.map((change) => reader(change.path)));
    return formatted.filter((change, index) => (change.content ?? undefined) !== current[index]);
  }

  /**
   * The changes as the project's formatter leaves them: the tool writes its files in one line where
   * it can, and the project's `format:check` must pass on the branch as it is merged. A file oxfmt
   * refuses is written as it is.
   */
  private async formatted(
    projectId: string,
    branch: string,
    changes: { path: string; content: string | null }[],
  ) {
    return Promise.all(
      changes.map(async (change) => {
        if (change.content === null || !/\.(ts|json)$/.test(change.path)) return change;
        try {
          const { content } = await this.repositories.format(projectId, {
            branch,
            path: change.path,
            content: change.content,
          });
          return { ...change, content };
        } catch (error) {
          // Refused, the code cannot be formatted; else the executor failed.
          if (!(error instanceof ExecutorError && error.statusCode < 500)) {
            this.logger.warn(`${change.path} is not formatted: ${messageOf(error)}`);
          }
          return change;
        }
      }),
    );
  }
}
