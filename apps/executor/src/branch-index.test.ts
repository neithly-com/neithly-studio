import { Logger } from "@nestjs/common";
import type { ProjectIndex } from "@repo/element-index";
import { describe, expect, it, vi } from "vitest";

import { BranchIndexes } from "#src/branch-index";

const emptyIndex = (names: string[] = []): ProjectIndex => ({
  elements: [],
  permissionUses: [],
  problems: names.map((message) => ({
    key: "x" as never,
    code: "test",
    message,
    path: "a.ts",
    severity: "warning" as const,
  })),
});

const logger = new Logger("test");
const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
const asLogger = () => logger;

/** A repository that reads two files and has no history. */
function repository() {
  const elementSources = vi.fn(async () => ({
    files: [{ path: "a.workflow.ts", text: "committed" }],
    truncated: false,
  }));
  const workflowHistory = vi.fn(async () => new Map());
  return { elementSources, workflowHistory, repo: { elementSources, workflowHistory } };
}

describe("BranchIndexes", () => {
  it("indexes a commit once for those who ask together", async () => {
    const { repo, elementSources } = repository();
    const run = vi.fn(async () => emptyIndex());
    const indexes = new BranchIndexes(asLogger(), run);
    await Promise.all([
      indexes.commit("p", repo as never, "h1"),
      indexes.commit("p", repo as never, "h1"),
    ]);
    expect(run).toHaveBeenCalledTimes(1);
    expect(elementSources).toHaveBeenCalledTimes(1);
  });

  it("reads the drafts over the files of the commit, and says how long it took", async () => {
    const { repo } = repository();
    const seen: string[][] = [];
    const run = vi.fn(async (files: { path: string; text: string }[]) => {
      seen.push(files.map((file) => `${file.path}=${file.text}`));
      return emptyIndex(files.length > 1 ? ["drafted"] : []);
    });
    const indexes = new BranchIndexes(asLogger(), run);
    const answer = await indexes.withDrafts("p", repo as never, "dev", "h1", [
      { path: "b.workflow.ts", text: "draft" },
    ]);
    expect(seen.at(-1)).toEqual(["a.workflow.ts=committed", "b.workflow.ts=draft"]);
    expect(answer.problems.map((problem) => problem.message)).toEqual(["drafted"]);
    expect(answer.atCommit).toBeUndefined();
    expect(typeof answer.tookMs).toBe("number");
  });

  it("answers the same drafts from its cache, and other drafts again", async () => {
    const { repo } = repository();
    const run = vi.fn(async () => emptyIndex());
    const indexes = new BranchIndexes(asLogger(), run);
    const draft = { path: "b.workflow.ts", text: "one" };
    await indexes.withDrafts("p", repo as never, "dev", "h1", [draft]);
    await indexes.withDrafts("p", repo as never, "dev", "h1", [draft]);
    expect(run).toHaveBeenCalledTimes(2); // the commit, then the drafts once
    await indexes.withDrafts("p", repo as never, "dev", "h1", [{ ...draft, text: "two" }]);
    expect(run).toHaveBeenCalledTimes(3);
  });

  it("gives the commit's index, said so, when the drafts cannot be indexed", async () => {
    const { repo } = repository();
    let calls = 0;
    const run = vi.fn(async () => {
      calls += 1;
      if (calls === 1) return emptyIndex(["at commit"]);
      return undefined; // out of time
    });
    const indexes = new BranchIndexes(asLogger(), run);
    const answer = await indexes.withDrafts("p", repo as never, "dev", "h1", [
      { path: "b.workflow.ts", text: "draft" },
    ]);
    expect(answer.atCommit).toBe(true);
    expect(answer.problems.map((problem) => problem.message)).toEqual(["at commit"]);
  });

  it("gives the commit's index, said so, when the process fails", async () => {
    const { repo } = repository();
    let calls = 0;
    const run = vi.fn(async () => {
      calls += 1;
      if (calls === 1) return emptyIndex();
      throw new Error("worker died");
    });
    const indexes = new BranchIndexes(asLogger(), run);
    const answer = await indexes.withDrafts("p", repo as never, "dev", "h1", [
      { path: "b.workflow.ts", text: "draft" },
    ]);
    expect(answer.atCommit).toBe(true);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("worker died"));
  });

  it("runs one index at a time for a branch: the newest request replaces the ones waiting", async () => {
    const { repo } = repository();
    const gates: (() => void)[] = [];
    const ran: string[] = [];
    const run = vi.fn(async (files: { path: string; text: string }[]) => {
      const draft = files.find((file) => file.path === "b.workflow.ts")?.text;
      if (draft) {
        ran.push(draft);
        await new Promise<void>((resolve) => gates.push(resolve));
      }
      return emptyIndex(draft ? [draft] : []);
    });
    const indexes = new BranchIndexes(asLogger(), run);
    const ask = (text: string) =>
      indexes.withDrafts("p", repo as never, "dev", "h1", [{ path: "b.workflow.ts", text }]);
    const first = ask("one");
    await vi.waitFor(() => expect(gates).toHaveLength(1));
    const second = ask("two");
    const third = ask("three");
    gates.shift()?.();
    await first;
    await vi.waitFor(() => expect(gates).toHaveLength(1));
    gates.shift()?.();
    const [two, three] = await Promise.all([second, third]);
    expect(ran).toEqual(["one", "three"]);
    expect(two.problems.map((problem) => problem.message)).toEqual(["three"]);
    expect(three).toBe(two);
  });
});
