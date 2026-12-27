import { type DraftSource, KEPT_VERSION, readFile, versionStarts } from "@repo/element-index";

import { BranchIndexes, HISTORY_LIMITS } from "#src/branch-index";
import { messageOf } from "#src/failures";
import { Locks } from "#src/locks";
import { branchName, InvalidRequest } from "#src/names";
import { NotFound, Repository } from "#src/repository";
import { patternOf } from "#src/search";
import { runSearch } from "#src/searcher";
import { type SearchRequest } from "#src/workspaces/inputs";
import {
  MAX_FILE_BYTES,
  MAX_RAW_BYTES,
  MAX_ARCHIVE_BYTES,
  FILES_LIMIT,
  SOURCE_LIMITS,
  SEARCH_LIMITS,
  SEARCH_RESULTS,
  SEARCH_TIMEOUT_MS,
  BINARY_PREFIX,
} from "#src/workspaces/limits";

// The test of the paths of the language server reads it here: kept for it.

/** What the reads of a branch need of the workspaces, handed over by the service. */
export type ReadDeps = {
  locks: Locks;
  repository: (projectId: string) => Promise<{ repository: Repository }>;
  indexes: BranchIndexes;
};

/**
 * The reads of a branch: its tree, files, element index, the history of a workflow's versions, a
 * file, its bytes, the archive and the search. Cut from `WorkspacesService`, which keeps a method
 * of each name that calls these. They take the read lock of the project, never the write lock.
 */
export class BranchReads {
  constructor(private readonly deps: ReadDeps) {}

  tree(projectId: string, branch: string, path: string) {
    return this.deps.locks.read(projectId, async () => {
      const { repository } = await this.deps.repository(projectId);
      return { branch, path, entries: await repository.tree(branch, path) };
    });
  }

  /** The paths of every file of a branch, for the palette of the console (ADR 0020). */
  files(projectId: string, branch: string) {
    return this.deps.locks.read(projectId, async () => {
      const { repository } = await this.deps.repository(projectId);
      const { paths, truncated } = await repository.files(branchName(branch), FILES_LIMIT);
      return { branch, paths, truncated };
    });
  }

  /**
   * The element index of a branch: its workflows, functions, events and tables, and what is wrong
   * with them. Kept by commit; the outline of each workflow is left out (the console reads it from
   * the file it opens).
   */
  index(projectId: string, branch: string) {
    return this.deps.locks.read(projectId, async () => {
      const { repository } = await this.deps.repository(projectId);
      const head = await repository.requireHead(branch);
      return { branch, ...(await this.deps.indexes.commit(projectId, repository, head)) };
    });
  }

  /**
   * The same index with the drafts of the branch over its head (#2093): what the branch will be
   * once committed. Said so when it cannot be made (`atCommit`) and how long it took (`tookMs`).
   */
  async indexWithDrafts(projectId: string, branch: string, drafts: DraftSource[]) {
    // The lock is held to read the head, not while the index is made: a commit is immutable, and a
    // writer of the project would wait for seconds behind a computation it does not touch.
    const { repository, head } = await this.deps.locks.read(projectId, async () => {
      const { repository } = await this.deps.repository(projectId);
      return { repository, head: await repository.requireHead(branch) };
    });
    const made = await this.deps.indexes.withDrafts(projectId, repository, branch, head, drafts);
    return { branch, ...made };
  }

  /**
   * Where the code of version `version` of the workflow `slug` is (ADR 0022): in the branch
   * itself, or in the newest commit of its history that has it, for the console to restore it
   * for the runs it blocks.
   */
  async versionSource(projectId: string, branch: string, slug: string, version: number) {
    const declares = (path: string, text: string) =>
      readFile(path, text).elements.some(
        (element) =>
          element.kind === "workflow" && element.slug === slug && element.version === version,
      );
    const index = await this.index(projectId, branch);
    const here = index.elements.find(
      (element) =>
        element.kind === "workflow" && element.slug === slug && element.version === version,
    );
    if (here) return { branch, inHead: true, path: here.path, commit: index.head, content: null };
    return this.deps.locks.read(projectId, async () => {
      const { repository } = await this.deps.repository(projectId);
      const found = await repository.findWorkflowFile(index.head, declares, SOURCE_LIMITS);
      if (!found) {
        throw new NotFound(`No commit of ${branch} has version ${version} of ${slug}`);
      }
      return { branch, inHead: false, path: found.path, commit: found.commit, content: found.text };
    });
  }

  /**
   * When each version of the workflow `slug` started on the branch, and why (ADR 0022,
   * « v4 · abc1234 »): read in the history of its file, as far as the index reads it.
   */
  /** When the commits were made: `{ dates: { <full sha>: <ISO date> } }`. */
  async commitDates(projectId: string, shas: string[]) {
    return this.deps.locks.read(projectId, async () => {
      const { repository } = await this.deps.repository(projectId);
      return { dates: await repository.commitDates(shas) };
    });
  }

  async versionHistory(projectId: string, branch: string, slug: string) {
    const index = await this.index(projectId, branch);
    const workflow = index.elements.find(
      (element) =>
        element.kind === "workflow" && element.slug === slug && !KEPT_VERSION.test(element.path),
    );
    if (!workflow) throw new NotFound(`No workflow ${slug} in ${branch}`);
    return this.deps.locks.read(projectId, async () => {
      const { repository } = await this.deps.repository(projectId);
      const history =
        (await repository.workflowHistory(index.head, [workflow.path], HISTORY_LIMITS)).get(
          workflow.path,
        ) ?? [];
      const { versions, complete } = versionStarts(workflow.path, history, {
        bounded: history.length >= HISTORY_LIMITS.perFile,
      });
      return { branch, head: index.head, path: workflow.path, versions, complete };
    });
  }

  file(projectId: string, branch: string, path: string, commit?: string) {
    return this.deps.locks.read(projectId, async () => {
      const { repository } = await this.deps.repository(projectId);
      return { branch, ...(await repository.readFile(branch, path, MAX_FILE_BYTES, commit)) };
    });
  }

  /** The bytes of a file of a branch, whatever they hold, in base64: an image, a download. */
  raw(projectId: string, branch: string, path: string) {
    return this.deps.locks.read(projectId, async () => {
      const { repository } = await this.deps.repository(projectId);
      const { bytes, ...blob } = await repository.readBlob(branch, path, MAX_RAW_BYTES);
      return { branch, ...blob, content: bytes.toString("base64") };
    });
  }

  /** The committed files of a branch as a zip, in base64: the code of a project with no remote. */
  archive(projectId: string, branch: string, prefix: string) {
    return this.deps.locks.read(projectId, async () => {
      const { repository } = await this.deps.repository(projectId);
      const { commit, bytes } = await repository.archive(branch, prefix, MAX_ARCHIVE_BYTES);
      return { branch, commit, size: bytes.length, content: bytes.toString("base64") };
    });
  }

  /**
   * Searches the text files of a branch (Ctrl Maj F in the editor), each draft the API sends in
   * place of its file. Read first, then matched in a process apart, which has SEARCH_TIMEOUT_MS: a
   * pattern that backtracks without end holds neither the project, whose deletion waits for its
   * reads, nor the executor. A regular expression that does not read is refused before anything is
   * read.
   */
  async search(projectId: string, input: SearchRequest) {
    try {
      patternOf(input);
    } catch (error) {
      throw new InvalidRequest(`The pattern does not read: ${messageOf(error)}`);
    }
    const read = await this.deps.locks.read(projectId, async () => {
      const { repository } = await this.deps.repository(projectId);
      const head = await repository.requireHead(input.branch);
      return { head, ...(await repository.textFiles(head, () => true, SEARCH_LIMITS)) };
    });
    const drafted = new Set(input.drafts.map((draft) => draft.path));
    const files = [
      ...read.files
        .filter((file) => !drafted.has(file.path))
        .map((file) => ({ ...file, draft: false })),
      ...input.drafts.flatMap((draft) =>
        draft.content === null ? [] : [{ path: draft.path, text: draft.content, draft: true }],
      ),
    ]
      .filter((file) => !file.text.slice(0, BINARY_PREFIX).includes("\0"))
      // By code point, as git sorts paths.
      .toSorted((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
    const { query, caseSensitive, wholeWord, regex } = input;
    const found = await runSearch(
      { query, caseSensitive, wholeWord, regex, files, limit: SEARCH_RESULTS },
      SEARCH_TIMEOUT_MS,
    );
    return {
      branch: input.branch,
      head: read.head,
      files: found?.files ?? [],
      total: found?.total ?? 0,
      truncated: found?.truncated ?? false,
      partial: read.truncated,
      timedOut: found === undefined,
    };
  }
}
