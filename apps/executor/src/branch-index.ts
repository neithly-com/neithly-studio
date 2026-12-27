import { createHash } from "node:crypto";

import type { Logger } from "@nestjs/common";
import {
  breakingWithoutVersion,
  type DraftSource,
  KEPT_VERSION,
  oldVersionUses,
  overlayDrafts,
  type Problem,
  type ProjectIndex,
} from "@repo/element-index";

import { messageOf } from "#src/failures";
import { INDEX_TIMEOUT_MS, runIndex } from "#src/index-runner";
import type { Repository } from "#src/repository";

/** What the element index reads of a branch: its element files and modules, each this small. */
export const INDEX_LIMITS = { files: 2000, bytes: 512 * 1024 };
/**
 * How far back the index looks for where the version of each workflow started (ADR 0022): the
 * last commits that touched a workflow file, and of those, the last ones of each file.
 */
export const HISTORY_LIMITS = { commits: 500, perFile: 50, bytes: INDEX_LIMITS.bytes };
/** The commits whose index is kept, by project, and the indexes with drafts kept for them. */
const KEPT_INDEXES = 32;
const KEPT_SOURCES = 2;
const KEPT_DRAFTED = 8;
const COMMIT_TIMEOUT_MS = 10 * 60_000;

type Files = { path: string; text: string }[];

/** An index as the API gives it: each workflow without its outline. */
export function summaryOf(head: string, index: ProjectIndex, truncated: boolean) {
  return {
    head,
    elements: index.elements.map((element) => {
      if (element.kind !== "workflow") return element;
      const { outline: _outline, declared: _declared, ...summary } = element;
      return summary;
    }),
    problems: index.problems,
    // The outlines stay here: what the old versions use goes with the summary, each once.
    oldVersionColumns: [
      ...new Map(
        oldVersionUses(index.elements).map(({ at: _at, ...use }) => [JSON.stringify(use), use]),
      ).values(),
    ],
    permissionUses: index.permissionUses,
    truncated,
  };
}
type Summary = ReturnType<typeof summaryOf>;

/** An index made with the drafts: how long it took, and whether it is the commit's after all. */
export type DraftedSummary = Summary & { atCommit?: true; tookMs?: number };

interface Committed {
  summary: Summary;
  /** The files read, kept for the newest commits only: an index with drafts starts from them. */
  files?: Files;
  /** What only the history of the commit says (ADR 0022): kept as it is with drafts too. */
  versions: Problem[];
}

/** The newest request waits for the one that runs; the ones it replaces get its answer. */
interface Slot {
  running?: Promise<unknown>;
  waiting?: { job: () => Promise<DraftedSummary>; promise?: Promise<DraftedSummary> };
}

/**
 * The element indexes of the branches (ADR 0020), kept by commit, and with the drafts of a branch
 * over its commit (#2093): the problems that only the whole project can say are then those of what
 * the branch will be once committed, not of its last commit. The computation is done in a process
 * apart where the executor is bundled (`index-runner.ts`), and never more than once at the same
 * time for a branch: the newest request wins.
 */
export class BranchIndexes {
  private readonly commits = new Map<string, Promise<Committed>>();
  private readonly drafted = new Map<string, Promise<DraftedSummary>>();
  private readonly slots = new Map<string, Slot>();

  constructor(
    private readonly logger: Logger,
    private readonly run: typeof runIndex = runIndex,
  ) {}

  /** The index of a commit, once for those who ask for it together. */
  commit(projectId: string, repository: Repository, head: string) {
    const key = `${projectId}\n${head}`;
    let index = this.commits.get(key);
    if (!index) {
      // Kept from the start, not from its end: the reads that come meanwhile wait for this one.
      index = this.readCommit(repository, head);
      this.commits.set(key, index);
      index.catch(() => this.commits.delete(key));
      this.forget(this.commits, KEPT_INDEXES);
      this.releaseSources(projectId);
    }
    return index.then(({ summary }) => summary);
  }

  /**
   * The index of the branch with its drafts. When it cannot be made (it takes longer than the
   * process allows, or fails), the index of the commit, said so: what the console shows then is
   * what it showed before drafts were read.
   */
  async withDrafts(
    projectId: string,
    repository: Repository,
    branch: string,
    head: string,
    drafts: readonly DraftSource[],
  ): Promise<DraftedSummary> {
    const key = `${projectId}\n${branch}\n${head}\n${hashOf(drafts)}`;
    const kept = this.drafted.get(key);
    if (kept) return kept;
    const job = async (): Promise<DraftedSummary> => {
      const committed = await this.committed(projectId, repository, head);
      const started = performance.now();
      const made = await this.made(committed, drafts);
      const result: DraftedSummary = made
        ? { ...made, tookMs: Math.round(performance.now() - started) }
        : { ...committed.summary, atCommit: true, tookMs: Math.round(performance.now() - started) };
      this.drafted.set(key, Promise.resolve(result));
      this.forget(this.drafted, KEPT_DRAFTED);
      return result;
    };
    return this.latest(`${projectId}\n${branch}`, job);
  }

  /** The commit read with its files: read again if its files were let go for newer commits. */
  private async committed(
    projectId: string,
    repository: Repository,
    head: string,
  ): Promise<Committed & { files: Files }> {
    await this.commit(projectId, repository, head);
    const key = `${projectId}\n${head}`;
    const kept = await this.commits.get(key);
    if (kept?.files) return { ...kept, files: kept.files };
    this.commits.delete(key);
    await this.commit(projectId, repository, head);
    const again = await this.commits.get(key);
    if (!again?.files) throw new Error(`The files of ${head} cannot be read`);
    return { ...again, files: again.files };
  }

  private async made(committed: Committed & { files: Files }, drafts: readonly DraftSource[]) {
    try {
      const files = overlayDrafts(committed.files, drafts);
      const index = await this.run(files);
      if (!index) {
        this.logger.warn(
          `The index with drafts of ${committed.summary.head} took more than ${INDEX_TIMEOUT_MS} ms: the commit's is given`,
        );
        return undefined;
      }
      index.problems.push(...committed.versions);
      return summaryOf(committed.summary.head, index, committed.summary.truncated);
    } catch (error) {
      this.logger.warn(`The index with drafts cannot be made: ${messageOf(error)}`);
      return undefined;
    }
  }

  private async readCommit(repository: Repository, head: string): Promise<Committed> {
    const { files, truncated } = await repository.elementSources(head, INDEX_LIMITS);
    // Where the executor is bundled this is done in a process apart: no other project waits. A
    // commit has no time limit but a long one: its index is what the console cannot do without.
    const index = await this.run(files, COMMIT_TIMEOUT_MS);
    if (!index) throw new Error(`The index of ${head} took more than ${COMMIT_TIMEOUT_MS} ms`);
    const versions = await this.versionProblems(repository, head, files);
    index.problems.push(...versions);
    return { summary: summaryOf(head, index, truncated), files, versions };
  }

  private latest(branchKey: string, job: () => Promise<DraftedSummary>) {
    let slot = this.slots.get(branchKey);
    if (!slot) {
      slot = {};
      this.slots.set(branchKey, slot);
    }
    const start = (next: () => Promise<DraftedSummary>) => {
      const running = next().finally(() => {
        slot.running = undefined;
        // An idle branch keeps no slot: the map holds the branches that are being worked on.
        if (!slot.waiting && this.slots.get(branchKey) === slot) this.slots.delete(branchKey);
      });
      slot.running = running;
      return running;
    };
    if (!slot.running) return start(job);
    if (slot.waiting) {
      slot.waiting.job = job;
      return slot.waiting.promise ?? job();
    }
    // The job to run is read when the one that runs is over: a newer request replaces it.
    const waiting: { job: () => Promise<DraftedSummary>; promise?: Promise<DraftedSummary> } = {
      job,
    };
    // A failure of the computation before is reported to those who asked for it, not to this one.
    const promise = slot.running
      .catch(() => undefined)
      .then(() => {
        slot.waiting = undefined;
        return start(waiting.job);
      });
    waiting.promise = promise;
    slot.waiting = waiting;
    return promise;
  }

  /**
   * The files of a project's commits are kept for its newest `KEPT_SOURCES` only (each project, not
   * the executor: three active projects would otherwise read their files again at every request).
   * What is let go is read again when an index with drafts needs it.
   */
  private releaseSources(projectId: string) {
    const ofProject = [...this.commits].filter(([key]) => key.startsWith(`${projectId}\n`));
    for (const [, entry] of ofProject.slice(0, Math.max(0, ofProject.length - KEPT_SOURCES))) {
      // A commit still being read is let go when it is read; one that failed is not kept at all,
      // and its error is the one of those who asked for it: nothing more to say here.
      entry.then(
        (kept) => {
          kept.files = undefined;
        },
        () => undefined,
      );
    }
  }

  /** The oldest entries go, the newest `keep` stay. */
  private forget<Value>(kept: Map<string, Promise<Value>>, keep: number) {
    const keys = [...kept.keys()];
    for (const old of keys.slice(0, Math.max(0, keys.length - keep))) kept.delete(old);
  }

  /**
   * The workflows whose code breaks the runs of their version against the commit where it
   * started (ADR 0022): code committed outside the tool, which raises the version itself. A
   * history that cannot be read leaves the check out, never the index.
   */
  private async versionProblems(repository: Repository, head: string, files: Files) {
    const workflows = files.filter(
      (file) => file.path.endsWith(".workflow.ts") && !KEPT_VERSION.test(file.path),
    );
    try {
      const histories = await repository.workflowHistory(
        head,
        workflows.map((file) => file.path),
        HISTORY_LIMITS,
      );
      return workflows.flatMap((file) => {
        const problem = breakingWithoutVersion(
          file.path,
          file.text,
          histories.get(file.path) ?? [],
        );
        return problem ? [problem] : [];
      });
    } catch (error) {
      this.logger.warn(`The versions of ${head} cannot be checked: ${messageOf(error)}`);
      return [];
    }
  }
}

/** The drafts as they are: a draft saved again, or one more, is another key. */
const hashOf = (drafts: readonly DraftSource[]) =>
  createHash("sha1")
    .update(JSON.stringify(drafts.toSorted((a, b) => (a.path < b.path ? -1 : 1))))
    .digest("hex");
