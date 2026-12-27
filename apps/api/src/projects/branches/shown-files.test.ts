import type { Db } from "@repo/db";
import { expect, it } from "vitest";

import { type ExecutorClient, ExecutorError } from "#src/projects/repository/executor-client";

import { shownFiles } from "./shown-files";

/** A branch with no draft, whose executor says what it is asked. */
function branchOf(files: Record<string, string>) {
  const asked: string[] = [];
  let down = false;
  const executor = {
    file: async (projectId: string, _branch: string, path: string, commit: string) => {
      asked.push(`${projectId} ${commit} ${path}`);
      if (down) throw new ExecutorError(503, "executor_unavailable", "It does not answer");
      if (!(path in files)) throw new ExecutorError(404, "not_found", `No file ${path}`);
      return { path, content: files[path]!, sha: "s" };
    },
  } as unknown as ExecutorClient;
  const db = { select: () => ({ from: () => ({ where: async () => [] }) }) } as unknown as Db;
  return {
    asked,
    setDown: (value: boolean) => {
      down = value;
    },
    read: async (path: string, projectId = "p", head = "h1") =>
      (await shownFiles(db, executor, { projectId, branch: "dev", head }))(path),
  };
}

it("asks once for a file of a commit, absent or not, and again at another commit", async () => {
  const { asked, read } = branchOf({ "a.ts": "a" });
  expect(await read("a.ts")).toMatchObject({ content: "a", base: "h1" });
  expect(await read("a.ts")).toMatchObject({ content: "a", base: "h1" });
  expect(await read("no.ts")).toBeUndefined();
  expect(await read("no.ts")).toBeUndefined();
  expect(asked).toEqual(["p h1 a.ts", "p h1 no.ts"]);
  await read("a.ts", "p", "h2");
  await read("a.ts", "q");
  expect(asked.slice(2)).toEqual(["p h2 a.ts", "q h1 a.ts"]);
});

it("does not take an executor that does not answer for an absent file", async () => {
  const { read, setDown } = branchOf({ "a.ts": "a" });
  setDown(true);
  await expect(read("a.ts")).rejects.toMatchObject({ problem: "executor_unavailable" });
  setDown(false);
  expect(await read("a.ts")).toMatchObject({ content: "a" });
});
