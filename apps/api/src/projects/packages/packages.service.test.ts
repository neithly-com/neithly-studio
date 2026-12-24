import { describe, expect, it, vi } from "vitest";

import type { BranchCommits } from "#src/projects/branches/branch-commits.service";
import type { DevService } from "#src/projects/dev/dev.service";
import { PackagesService } from "#src/projects/packages/packages.service";
import { ExecutorError, type ExecutorClient } from "#src/projects/repository/executor-client";
import { FakeExecutor } from "#src/projects/repository/executor.fixture";
import type { RepositoryService } from "#src/projects/repository/repository.service";

// The packages of a project (ADR 0089, docs/test-plan: npm packages): who may change what, and
// what the commit says.

const ADA = { name: "Ada", email: "ada@example.com" };

function setup({ protectedBranch = false } = {}) {
  const executor = new FakeExecutor();
  const started: { message: string; author: typeof ADA }[] = [];
  const startPackages = vi.fn(
    async (
      projectId: string,
      body: Parameters<FakeExecutor["startPackages"]>[1],
      message: string,
      author: typeof ADA,
    ) => {
      started.push({ message, author });
      return executor.startPackages(projectId, body);
    },
  );
  const repositories = {
    existing: vi.fn(async () => ({})),
    startPackages,
  } as unknown as RepositoryService;
  const branchCommits = {
    refuseProtected: vi.fn(async () => {
      if (protectedBranch) throw new ExecutorError(409, "branch_protected", "protected");
    }),
  } as unknown as BranchCommits;
  const dev = { inBackground: vi.fn(), redeploy: vi.fn() } as unknown as DevService;
  const service = new PackagesService(
    repositories,
    executor as unknown as ExecutorClient,
    branchCommits,
    dev,
  );
  return { service, executor, started, startPackages };
}

/** A project whose workspace has its branch main. */
async function withMain(executor: FakeExecutor) {
  await executor.createWorkspace("p", { defaultBranch: "main" });
  executor.workspaces.get("p")?.branches.set("main", "a".repeat(40));
}

const body = {
  branch: "main",
  action: "add" as const,
  name: "necord",
  target: "apps/bot",
};

describe("PackagesService", () => {
  it("signs the commit with the account and says what it does", async () => {
    const { service, executor, started } = setup();
    await withMain(executor);

    const job = await service.change("p", body, ADA, { admin: false });

    expect(job).toMatchObject({ kind: "packages", branch: "main" });
    expect(started).toEqual([{ message: "chore: add necord in apps/bot", author: ADA }]);
    expect(executor.packageChanges).toMatchObject([{ projectId: "p", name: "necord" }]);
  });

  it("names the root, and a removal, in the message of the commit", async () => {
    const { service, executor, started } = setup();
    await withMain(executor);

    await service.change("p", { ...body, action: "remove", target: "." }, ADA, { admin: false });

    expect(started[0]?.message).toBe("chore: remove necord from the project");
  });

  it("lets an admin allow an install script", async () => {
    const { service, executor } = setup();
    await withMain(executor);

    await service.change("p", { ...body, allowScripts: ["necord"] }, ADA, { admin: true });

    expect(executor.packageChanges[0]?.allowScripts).toEqual(["necord"]);
  });

  it("refuses an install script allowed by someone who is not an admin, before any command", async () => {
    const { service, startPackages } = setup();
    await expect(
      service.change("p", { ...body, allowScripts: ["necord"] }, ADA, { admin: false }),
    ).rejects.toMatchObject({ response: { problem: "admin_only_scripts" } });
    expect(startPackages).not.toHaveBeenCalled();
  });

  it("refuses a protected branch", async () => {
    const { service, startPackages } = setup({ protectedBranch: true });
    await expect(service.change("p", body, ADA, { admin: true })).rejects.toBeInstanceOf(
      ExecutorError,
    );
    expect(startPackages).not.toHaveBeenCalled();
  });

  it("searches and reads the registry through the executor", async () => {
    const { service, executor } = setup();
    executor.packagesOfRegistry.hits.push({
      name: "necord",
      version: "7.1.2",
      description: null,
      publishedAt: null,
    });
    expect(await service.search("neco")).toEqual({
      hits: [{ name: "necord", version: "7.1.2", description: null, publishedAt: null }],
    });
    await expect(service.details("nope", undefined)).rejects.toBeInstanceOf(ExecutorError);
  });
});
