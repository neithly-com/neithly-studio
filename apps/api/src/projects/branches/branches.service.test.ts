import { describe, expect, it } from "vitest";

import { BranchesService } from "#src/projects/branches/branches.service";

/** A service over a fake database holding these draft paths, and a fake executor. */
function service(paths: string[]) {
  const db = {
    select: () => ({
      from: () => ({ where: () => ({ orderBy: async () => paths.map((path) => ({ path })) }) }),
    }),
  };
  return new BranchesService(
    db as never,
    { existing: async () => ({}) } as never,
    {} as never,
    {
      ownCommits: async () => ({ branch: "feature/x", head: "abc", total: 0, items: [] }),
    } as never,
  );
}

describe("what deleting a branch would take with it", () => {
  it("names the drafts kept on it, and counts them", async () => {
    const read = await service(["b.ts", "a.ts"]).deletion("project", "feature/x");
    expect(read.drafts).toBe(2);
    expect(read.draftPaths).toEqual(["b.ts", "a.ts"]);
  });

  it("names the first 50 only, and still counts all of them", async () => {
    const paths = Array.from({ length: 60 }, (_, index) => `f${index}.ts`);
    const read = await service(paths).deletion("project", "feature/x");
    expect(read.drafts).toBe(60);
    expect(read.draftPaths).toHaveLength(50);
  });

  it("has none when the branch holds no draft", async () => {
    const read = await service([]).deletion("project", "feature/x");
    expect(read).toMatchObject({ drafts: 0, draftPaths: [] });
  });
});
