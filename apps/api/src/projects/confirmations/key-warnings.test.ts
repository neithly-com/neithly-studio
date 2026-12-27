import { draftsTable } from "@repo/db";
import type { Job } from "@repo/schemas";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import {
  LOSS,
  SECRET_LINE,
  warnedProject,
} from "#src/projects/confirmations/warned-project.fixture";

// What an API key meets where a person is warned (ADR 0111).

describe("the warnings an API key meets", () => {
  const {
    executor,
    db,
    api,
    projectId,
    asKey,
    head,
    change,
    checked,
    merge,
    warnOf,
    save,
    commit,
    deploy,
    hold,
  } = warnedProject();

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
        .post(`/projects/${projectId()}/branch-merges?source=work&target=dev`)
        .send({ expected: stale })
        .expect(409);
      expect(body.problem).toBe("branch_moved");
    });

    it("cannot be prepared by settling conflicts, whose texts no check has read", async () => {
      await change("dev", { "orders.md": "other\n" });
      const settle = () =>
        api()
          .post(`/projects/${projectId()}/branch-merges/conflicts?source=work&target=dev`)
          .send({
            expected: { source: head("work"), target: head("dev") },
            files: [{ path: "orders.md", content: SECRET_LINE }],
          });
      const before = head("work");
      const key = asKey();
      await settle().expect(403);
      expect(head("work")).toBe(before);
      key.mockRestore();
      await settle().expect(201);
      expect(head("work")).not.toBe(before);
    });
  });

  describe("a commit", () => {
    it("goes through once the checks of these very drafts passed", async () => {
      await save("a.md", "# A\n");
      await checked("work", {}, true);
      asKey();
      await commit(["a.md"]).expect(201);
    });

    it("waits for new checks when a draft it takes was saved since", async () => {
      await save("a.md", "# A\n");
      await checked("work", {}, true);
      await api()
        .put(`/projects/${projectId()}/repository/drafts`)
        .send({
          branch: "work",
          path: "a.md",
          content: "# A 2\n",
          encoding: "utf-8",
          base: head("work"),
          baseSha: null,
        })
        .expect(200);
      const before = head("work");
      asKey();
      const { body } = await commit(["a.md"]).expect(409);
      expect(body.problem).toBe("checks_needed");
      expect(head("work")).toBe(before);
    });

    it("needs the checks of the drafts it takes, not of others beside them", async () => {
      await save("a.md", "# A\n");
      await save("b.md", "# B\n");
      await checked("work", {}, true);
      asKey();
      expect((await commit(["a.md"]).expect(409)).body.problem).toBe("checks_needed");
      await checked("work", {}, true, ["a.md"]);
      expect(executor.checks.at(-1)!.drafts!.changes.map((one) => one.path)).toEqual(["a.md"]);
      await commit(["a.md"]).expect(201);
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

    it("waits for new checks when the text of a draft changed under the same date", async () => {
      await save("a.md", "# A\n");
      await checked("work", {}, true);
      await db()
        .update(draftsTable)
        .set({ content: SECRET_LINE })
        .where(eq(draftsTable.projectId, projectId()));
      asKey();
      expect((await commit(["a.md"]).expect(409)).body.problem).toBe("checks_needed");
    });

    it("asks no checks of a person", async () => {
      await save("a.md", "# A\n");
      await commit(["a.md"]).expect(201);
    });
  });

  describe("a deploy of Dev", () => {
    it("held on this commit stays so for a key that asks it anyway, and not for a person", async () => {
      await deploy({});
      hold(head("dev"));
      const count = executor.deploysAnyway.length;
      const key = asKey();
      const refused = await deploy({ anyway: true });
      expect(refused.status).toBe(409);
      expect(refused.body).toMatchObject({
        problem: "confirmation_required",
        warnings: [{ kind: "migration_unwritten" }],
      });
      expect(executor.deploysAnyway).toHaveLength(count);
      key.mockRestore();
      expect((await deploy({ anyway: true })).status).toBe(202);
      expect(executor.deploysAnyway.at(-1)).toBe(true);
    });

    it("is made for a key, never past what holds it, once the branch moved", async () => {
      await deploy({});
      hold("f".repeat(40));
      asKey();
      expect((await deploy({ anyway: true })).status).toBe(202);
      expect(executor.deploysAnyway.at(-1)).toBe(false);
    });

    it("is made for a key when nothing holds it", async () => {
      asKey();
      expect((await deploy({ anyway: true })).status).toBe(202);
      expect(executor.deploysAnyway.at(-1)).toBe(false);
    });
  });
});
