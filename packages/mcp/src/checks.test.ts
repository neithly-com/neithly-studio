import { describe, expect, it } from "vitest";

import type { Api } from "#src/api";
import { checkDrafts } from "#src/checks";
import { checksNeeded, connect, HEAD, json, P, REPO, SHA, textOf } from "#src/server.fixture";

const clockWorkflow = `import { Workflow } from "#src/workflows/workflow.decorator";

@Workflow({ slug: "a", trigger: { type: "manual" }, input: schema })
export class AWorkflow {
  async run(input: Input) {
    return Date.now();
  }
}
`;

describe("the checks a commit or a merge waits for", () => {
  it("commits nothing when the checks of the drafts fail, and gives what they wrote", async () => {
    const { client, seen } = await connect({
      [`GET /session`]: () => json({ account: { name: "Ada", email: "ada@test.dev" } }),
      [`POST ${REPO}/checks`]: () =>
        json({
          id: "j1",
          status: "failed",
          steps: [{ name: "checks", status: "failed", output: "TS2307: Cannot find module" }],
        }),
      [`POST ${REPO}/commits`]: checksNeeded,
    });
    const refused = await client.callTool({
      name: "commit_changes",
      arguments: { projectId: P, branch: "feature/x", message: "x", paths: ["a.md"] },
    });
    expect(refused.isError).toBe(true);
    expect(textOf(refused)).toContain("TS2307");
    // Not asked again: the API would refuse it.
    expect(seen.filter((call) => call.path.endsWith("/commits"))).toHaveLength(1);
  });

  it("commits once the checks it started passed", async () => {
    const { client, seen } = await connect({
      [`GET /session`]: () => json({ account: { name: "Ada", email: "ada@test.dev" } }),
      [`POST ${REPO}/commits`]: () =>
        seen.some((call) => call.path === `${REPO}/checks`)
          ? json({ commit: HEAD })
          : checksNeeded(),
    });
    const result = await client.callTool({
      name: "commit_changes",
      arguments: { projectId: P, branch: "feature/x", message: "x", paths: ["a.md"] },
    });
    expect(JSON.parse(textOf(result))).toMatchObject({ commit: HEAD });
    expect(seen.find((call) => call.path === `${REPO}/checks`)!.body).toEqual({
      branch: "feature/x",
      drafts: true,
      paths: ["a.md"],
    });
  });

  it("gives what the checks wrote when they failed before the call", async () => {
    const { client, seen } = await connect({
      [`GET /session`]: () => json({ account: { name: "Ada", email: "ada@test.dev" } }),
      [`GET ${REPO}/jobs/j1`]: () =>
        json({
          id: "j1",
          status: "failed",
          steps: [{ name: "checks", status: "failed", output: "TS2307: Cannot find module" }],
        }),
      [`POST ${REPO}/commits`]: () =>
        json(
          {
            statusCode: 409,
            problem: "confirmation_required",
            message: "Not committed: the checks did not pass",
            warnings: [{ kind: "checks_failed", jobId: "j1" }],
          },
          409,
        ),
    });
    const refused = await client.callTool({
      name: "commit_changes",
      arguments: { projectId: P, branch: "feature/x", message: "x", paths: ["a.md"] },
    });
    expect(refused.isError).toBe(true);
    expect(textOf(refused)).toContain("TS2307");
    expect(seen.some((call) => call.path === `${REPO}/checks`)).toBe(false);
  });

  it("says that an install failed, not that the code is wrong", async () => {
    const { client, seen } = await connect({
      [`GET /session`]: () => json({ account: { name: "Ada", email: "ada@test.dev" } }),
      [`POST ${REPO}/checks`]: () =>
        json({
          id: "j2",
          status: "failed",
          steps: [{ name: "install", status: "failed", output: "ERR_PNPM_FETCH" }],
        }),
      [`POST ${REPO}/commits`]: checksNeeded,
    });
    const result = await client.callTool({
      name: "commit_changes",
      arguments: { projectId: P, branch: "feature/x", message: "x", paths: ["a.md"] },
    });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain(
      "the install step failed before the checks could read the code",
    );
    expect(textOf(result)).toContain("ERR_PNPM_FETCH");
    expect(seen.filter((call) => call.path.endsWith("/commits"))).toHaveLength(1);
  });

  it("waits for the checks that run already, and gives their job when they outlast the call", async () => {
    const { client, seen } = await connect({
      [`GET /session`]: () => json({ account: { name: "Ada", email: "ada@test.dev" } }),
      [`GET ${REPO}/jobs/j1`]: () => json({ id: "j1", status: "running", steps: [] }),
      [`POST ${REPO}/commits`]: () =>
        json({ statusCode: 409, problem: "checks_needed", message: "They run", jobId: "j1" }, 409),
    });
    // A wait of 40 s would stretch the test: the clock is moved instead.
    const realNow = Date.now;
    let offset = 0;
    Date.now = () => realNow() + offset;
    const timer = setInterval(() => (offset += 20_000), 50);
    try {
      const result = await client.callTool({
        name: "commit_changes",
        arguments: { projectId: P, branch: "feature/x", message: "x", paths: ["a.md"] },
      });
      expect(result.isError).toBe(true);
      expect(textOf(result)).toContain("Call get_job j1 until it has ended");
    } finally {
      clearInterval(timer);
      Date.now = realNow;
    }
    // No second job beside the one that runs.
    expect(seen.some((call) => call.path === `${REPO}/checks`)).toBe(false);
  });

  it("does not merge a branch whose committed checks fail", async () => {
    const { client, seen } = await connect({
      [`GET /session`]: () => json({ account: { name: "Ada", email: "ada@test.dev" } }),
      [`GET /projects/${P}/branch-merges/comparison`]: () =>
        json({ source: { head: HEAD }, target: { head: SHA }, files: { total: 0, items: [] } }),
      [`POST ${REPO}/checks`]: () =>
        json({
          id: "j3",
          status: "failed",
          steps: [{ name: "checks", status: "failed", output: "TS2307" }],
        }),
      [`POST /projects/${P}/branch-merges`]: checksNeeded,
    });
    const refused = await client.callTool({
      name: "merge_branches",
      arguments: { projectId: P, source: "feature/x", target: "main" },
    });
    expect(refused.isError).toBe(true);
    expect(textOf(refused)).toContain("TS2307");
    expect(seen.find((call) => call.path === `${REPO}/checks`)!.body).toEqual({
      branch: "feature/x",
      drafts: false,
    });
    expect(seen.filter((call) => call.path === `/projects/${P}/branch-merges`)).toHaveLength(1);
  });

  it("gives the job to follow when the checks outlast the call", async () => {
    const seen: string[] = [];
    const api = {
      send: async () => ({ id: "j1", status: "running", steps: [] }),
      get: async (path: string) => {
        seen.push(path);
        return { id: "j1", status: "running", steps: [] };
      },
    } as unknown as Api;
    const answer = await checkDrafts(api, P, "feature/x", { deadline: 0 });
    expect(answer).toMatchObject({ status: "running", jobId: "j1" });
    expect(answer.next).toContain("get_job");
    expect(seen).toEqual([]);
  });

  describe("asking the person of the key", () => {
    const CONFIRMATION = "22222222-2222-4222-8222-222222222222";
    const COMMIT = { projectId: P, branch: "feature/x", message: "x", paths: ["a.md"] };
    const session = () => json({ account: { name: "Ada", email: "ada@test.dev" } });
    const asked = () =>
      json(
        {
          statusCode: 409,
          problem: "confirmation_required",
          message: "Not done",
          confirmationId: CONFIRMATION,
          warnings: [{ kind: "checks_failed", jobId: "j1" }],
        },
        409,
      );

    it("asks once the checks it ran failed, and tells what to follow", async () => {
      const { client, seen } = await connect({
        [`GET /session`]: session,
        [`POST ${REPO}/checks`]: () =>
          json({ id: "j1", status: "failed", steps: [{ name: "checks", status: "failed" }] }),
        [`POST ${REPO}/commits`]: () =>
          seen.some((call) => call.path === `${REPO}/checks`) ? asked() : checksNeeded(),
      });
      const result = await client.callTool({
        name: "commit_changes",
        arguments: { ...COMMIT, askConfirmation: true },
      });
      expect(result.isError).toBeUndefined();
      expect(JSON.parse(textOf(result))).toMatchObject({
        status: "asked",
        confirmationId: CONFIRMATION,
        next: expect.stringContaining("get_confirmation"),
      });
      expect(seen.findLast((call) => call.path.endsWith("/commits"))!.body).toMatchObject({
        askConfirmation: true,
        reported: [],
      });
    });

    it("sends the errors of the editor with a merge, as what it reports", async () => {
      const at = "apps/api/src/a.workflow.ts";
      const { client, seen } = await connect({
        [`GET /session`]: session,
        [`GET /projects/${P}/branch-merges/comparison`]: () =>
          json({
            source: { head: HEAD },
            target: { head: SHA },
            migrations: [{ path: "m.sql", warnings: [{ kind: "drop_table" }] }],
            files: { items: [{ path: at, status: "modified" }] },
          }),
        [`GET ${REPO}/file`]: () =>
          json({ content: clockWorkflow, encoding: "utf-8", commit: HEAD, sha: SHA }),
        [`POST /projects/${P}/branch-merges`]: asked,
      });
      const result = await client.callTool({
        name: "merge_branches",
        arguments: { projectId: P, source: "feature/x", target: "dev", askConfirmation: true },
      });
      expect(JSON.parse(textOf(result))).toMatchObject({ confirmationId: CONFIRMATION });
      const { reported } = seen.at(-1)!.body as { reported: string[] };
      expect(reported).toHaveLength(1);
      expect(reported[0]).toContain(at);
    });

    it("asks to deploy past the hold only when told to, and reads the answer", async () => {
      const E = "33333333-3333-4333-8333-333333333333";
      const deploy = `/projects/${P}/environments/${E}/dev/deploy`;
      const { client, seen } = await connect({
        [`POST ${deploy}`]: asked,
        [`GET /projects/${P}/confirmations/${CONFIRMATION}`]: () => json({ state: "refused" }),
      });
      const result = await client.callTool({
        name: "deploy_dev",
        arguments: { projectId: P, environmentId: E, askConfirmation: true },
      });
      expect(JSON.parse(textOf(result))).toMatchObject({ confirmationId: CONFIRMATION });
      expect(seen[0]!.body).toEqual({ anyway: true, askConfirmation: true });
      const answer = await client.callTool({
        name: "get_confirmation",
        arguments: { projectId: P, confirmationId: CONFIRMATION },
      });
      expect(JSON.parse(textOf(answer))).toMatchObject({ state: "refused" });
    });
  });
});
