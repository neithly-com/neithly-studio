import type { INestApplication } from "@nestjs/common";
import type { HeldWarning, Job } from "@repo/schemas";
import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { SessionReader } from "#src/accounts/signed-in.guard";
import { ExecutorClient } from "#src/projects/repository/executor-client";
import { FakeExecutor } from "#src/projects/repository/executor.fixture";
import { startApp, TEST_ACCOUNT } from "#src/testing";

// What an API key meets where a person is warned (ADR 0111).

type MigrationWarning = Extract<HeldWarning, { kind: "migrations" }>["warnings"][number];

const AUTHOR = { name: "Ada", email: "ada@test.dev" };
const TABLE = "packages/db/migrations/20261227080000_orders/migration.sql";
const LOSS: MigrationWarning = { kind: "drop_column", path: TABLE, table: "orders", column: "sum" };
const SECRET_LINE = `export const key = "${["sk", "live", "a1B2c3D4e5F6g7H8"].join("_")}";\n`;

describe("the warnings an API key meets", () => {
  const executor = new FakeExecutor();
  let app: INestApplication;
  let id: string;
  const api = () => request(app.getHttpServer());

  /** Every request after it comes with an API key, until the test ends. */
  const asKey = () =>
    vi
      .spyOn(app.get(SessionReader), "read")
      .mockResolvedValue({ ...TEST_ACCOUNT, viaKey: true } as never);

  const head = (branch: string) => executor.workspaces.get(id)!.branches.get(branch)!;

  const change = (branch: string, files: Record<string, string>) =>
    executor.commit(id, {
      branch,
      parent: head(branch),
      message: "feat: a change",
      author: AUTHOR,
      changes: Object.entries(files).map(([path, content]) => ({ path, content })),
    });

  /** Runs the checks of a branch as the console asks them, and ends them as said. */
  async function checked(branch: string, ended: Partial<Job> = {}, drafts = false) {
    const { body } = await api()
      .post(`/projects/${id}/repository/checks`)
      .send({ branch, drafts })
      .expect(202);
    const job = executor.jobsOf.get(id)!.find((one) => one.id === body.id)!;
    Object.assign(job, { status: "passed", commit: head(branch), ...ended });
    return job;
  }

  const merge = (source = "work", target = "dev") =>
    api()
      .post(`/projects/${id}/branch-merges?source=${source}&target=${target}`)
      .send({ expected: { source: head(source), target: head(target) } });

  const warnOf = (...warnings: MigrationWarning[]) => {
    const compare = executor.compare.bind(executor);
    vi.spyOn(executor, "compare").mockImplementation(async (...asked) => ({
      ...(await compare(...asked)),
      migrations: [{ path: TABLE, statements: [], warnings }] as never,
    }));
  };

  const save = (path: string, content: string) =>
    api()
      .put(`/projects/${id}/repository/drafts`)
      .send({
        branch: "work",
        path,
        content,
        encoding: "utf-8",
        base: head("work"),
        baseSha: null,
      })
      .expect(200);

  const commit = (paths: string[], extra = {}) =>
    api()
      .post(`/projects/${id}/repository/commits`)
      .send({ branch: "work", message: "feat: a change", paths, ...extra });

  beforeAll(async () => {
    app = await startApp({
      env: { ENVIRONMENT_KEYS_SECRET: "ab".repeat(32) },
      override: (builder) => builder.overrideProvider(ExecutorClient).useValue(executor),
    });
  });
  beforeEach(async () => {
    const { body } = await api()
      .post("/projects")
      .send({
        name: "Warnings of a key",
        applications: [{ slug: "api", name: "API", type: "api" }],
      })
      .expect(201);
    id = body.id;
    await api()
      .put(`/projects/${id}/repository`)
      .send({ start: "empty", defaultBranch: "main" })
      .expect(201);
    await api()
      .post(`/projects/${id}/repository/branches`)
      .send({ name: "work", from: "dev" })
      .expect(201);
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    await api().delete(`/projects/${id}`);
  });
  afterAll(() => app.close());

  describe("a merge", () => {
    beforeEach(async () => {
      await change("work", { "orders.md": "orders\n" });
    });

    it("goes through once the checks of its source passed on the commit it takes", async () => {
      await checked("work");
      asKey();
      const { body } = await merge().expect(200);
      expect(head("dev")).toBe(body.commit);
    });

    it.each<[string, Partial<Job> | undefined]>([
      ["did not run", undefined],
      ["passed on a commit before", { commit: "f".repeat(40) }],
      [
        "passed with drafts the commit lacks",
        { drafts: { count: 1, savedAt: "2026-12-27T08:00:00Z" } },
      ],
      ["failed before they read a commit", { status: "failed", commit: null }],
    ])("waits for its checks when they %s", async (_, ended) => {
      if (ended) await checked("work", ended);
      const before = head("dev");
      asKey();
      const { body } = await merge().expect(409);
      expect(body).toMatchObject({ problem: "checks_needed" });
      expect(body).not.toHaveProperty("jobId");
      expect(head("dev")).toBe(before);
    });

    it("gives the job to wait for while the checks run", async () => {
      const job = await checked("work", { status: "queued", commit: null });
      asKey();
      const { body } = await merge().expect(409);
      expect(body).toMatchObject({ problem: "checks_needed", jobId: job.id });
    });

    it("is refused when the checks failed, with the job and its step", async () => {
      const job = await checked("work", { status: "failed" });
      job.steps.at(-1)!.status = "failed";
      const before = head("dev");
      asKey();
      const { body } = await merge().expect(409);
      expect(body).toMatchObject({
        problem: "confirmation_required",
        warnings: [{ kind: "checks_failed", jobId: job.id, step: "checks" }],
      });
      expect(head("dev")).toBe(before);
    });

    it("is refused when its migrations may lose data, though its checks passed", async () => {
      await checked("work");
      warnOf(LOSS);
      const before = head("dev");
      const key = asKey();
      const { body } = await merge().expect(409);
      expect(body).toMatchObject({
        problem: "confirmation_required",
        warnings: [{ kind: "migrations", warnings: [LOSS] }],
      });
      expect(body.message).toContain("orders.sum");
      expect(head("dev")).toBe(before);
      // The person the console warned goes on.
      key.mockRestore();
      await merge().expect(200);
    });

    it("judges the commits the caller names, not others", async () => {
      await checked("work");
      const stale = { source: head("work"), target: head("dev") };
      await change("work", { "orders.md": "orders 2\n" });
      asKey();
      const { body } = await api()
        .post(`/projects/${id}/branch-merges?source=work&target=dev`)
        .send({ expected: stale })
        .expect(409);
      expect(body.problem).toBe("branch_moved");
    });

    it("does not bring such migrations by settling conflicts either", async () => {
      await change("dev", { "orders.md": "other\n" });
      warnOf(LOSS);
      const settle = () =>
        api()
          .post(`/projects/${id}/branch-merges/conflicts?source=work&target=dev`)
          .send({
            expected: { source: head("work"), target: head("dev") },
            files: [{ path: "orders.md", keep: "source" }],
          });
      const before = head("work");
      const key = asKey();
      const { body } = await settle().expect(409);
      expect(body.problem).toBe("confirmation_required");
      expect(head("work")).toBe(before);
      key.mockRestore();
      expect((await settle()).body).not.toHaveProperty("problem");
    });
  });

  describe("a commit", () => {
    it("goes through once the checks of these very drafts passed", async () => {
      await save("a.md", "# A\n");
      await checked("work", {}, true);
      asKey();
      await commit(["a.md"]).expect(201);
    });

    it("waits for new checks when a draft was saved since", async () => {
      await save("a.md", "# A\n");
      await checked("work", {}, true);
      await save("b.md", "# B\n");
      const before = head("work");
      asKey();
      const { body } = await commit(["a.md"]).expect(409);
      expect(body.problem).toBe("checks_needed");
      expect(head("work")).toBe(before);
    });

    it("says at once a secret and the checks that failed, whatever the caller accepts", async () => {
      await save("src/pay.ts", SECRET_LINE);
      const job = await checked("work", { status: "failed" }, true);
      const before = head("work");
      asKey();
      const { body } = await commit(["src/pay.ts"], { acceptSecrets: true }).expect(409);
      expect(body).toMatchObject({
        problem: "confirmation_required",
        warnings: [
          { kind: "secrets", findings: [{ path: "src/pay.ts", line: 1, kind: "stripe_key" }] },
          { kind: "checks_failed", jobId: job.id },
        ],
      });
      expect(JSON.stringify(body)).not.toContain("a1B2c3D4");
      expect(head("work")).toBe(before);
    });

    it("asks no checks of a person", async () => {
      await save("a.md", "# A\n");
      await commit(["a.md"]).expect(201);
    });
  });

  describe("a deploy of Dev", () => {
    const deploy = async (body: object) => {
      const { body: listed } = await api().get("/projects").expect(200);
      const environments = listed.projects.find((one: { id: string }) => one.id === id)
        .environments as { id: string; slug: string }[];
      const dev = environments.find((one) => one.slug === "dev")!;
      return api().post(`/projects/${id}/environments/${dev.id}/dev/deploy`).send(body);
    };
    /** The migration of the branch of Dev could not be written: its deploys are held. */
    const hold = () => {
      const deployDev = executor.deployDev.bind(executor);
      vi.spyOn(executor, "deployDev").mockImplementation(async (project, input) => {
        const made = await deployDev(project, input);
        if (!input.anyway) Object.assign(made.job, { status: "failed", held: "migration" });
        return made;
      });
    };

    it("is held for a key that asks it anyway, and not for a person", async () => {
      hold();
      const key = asKey();
      const refused = await deploy({ anyway: true });
      expect(refused.status).toBe(409);
      expect(refused.body).toMatchObject({
        problem: "confirmation_required",
        warnings: [{ kind: "migration_unwritten" }],
      });
      expect(executor.deploysAnyway.at(-1)).toBe(false);
      key.mockRestore();
      expect((await deploy({ anyway: true })).status).toBe(202);
      expect(executor.deploysAnyway.at(-1)).toBe(true);
    });

    it("is made for a key when nothing holds it", async () => {
      asKey();
      expect((await deploy({ anyway: true })).status).toBe(202);
      expect(executor.deploysAnyway.at(-1)).toBe(false);
    });
  });
});
