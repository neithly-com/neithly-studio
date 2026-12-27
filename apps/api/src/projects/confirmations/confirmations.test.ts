import { afterEach, describe, expect, it, vi } from "vitest";

import {
  KEY_NAME,
  LOSS,
  SECRET_LINE,
  warnedProject,
} from "#src/projects/confirmations/warned-project.fixture";

// What an API key asks of its person, who authorises it once in the console (ADR 0111).

const MINUTE = 60_000;
const OTHER = "00000000-0000-4000-8000-00000000000b";

describe("the requests of an API key", () => {
  const { executor, api, projectId, as, asKey, head, change, checked, ...on } = warnedProject();

  const asPerson = () => as({});
  const waiting = async () => (await api().get("/confirmations").expect(200)).body.confirmations;
  const path = (id: string) => `/projects/${projectId()}/confirmations/${id}`;
  const answer = (id: string, how: "authorize" | "refuse") => api().post(`${path(id)}/${how}`);
  /** Later, for the API alone: the requests of the test still wait for real. */
  const later = (minutes: number) => {
    const now = Date.now();
    vi.spyOn(Date, "now").mockReturnValue(now + minutes * MINUTE);
  };

  afterEach(() => vi.restoreAllMocks());

  /** A merge that loses data, asked with a key: the id of its request. */
  async function askMerge() {
    await change("work", { "orders.md": "orders\n" });
    await checked("work");
    on.warnOf(LOSS);
    asKey();
    const { body } = await on.merge("work", "dev", { askConfirmation: true }).expect(409);
    return body.confirmationId as string;
  }

  it("shows the account of the key what it asks, and nothing when it does not ask", async () => {
    await change("work", { "orders.md": "orders\n" });
    await checked("work");
    on.warnOf(LOSS);
    asKey();
    const { body: refused } = await on.merge().expect(409);
    expect(refused).not.toHaveProperty("confirmationId");
    const { body } = await on.merge("work", "dev", { askConfirmation: true }).expect(409);
    expect(body.problem).toBe("confirmation_required");
    asPerson();
    expect(await waiting()).toEqual([
      {
        id: body.confirmationId,
        projectId: projectId(),
        keyName: KEY_NAME,
        action: {
          kind: "merge",
          source: "work",
          target: "dev",
          expected: { source: head("work"), target: head("dev") },
        },
        warnings: [{ kind: "migrations", warnings: [LOSS] }],
        askedAt: expect.any(String),
        expiresAt: expect.any(String),
        state: "waiting",
      },
    ]);
    as({ id: OTHER });
    expect(await waiting()).toEqual([]);
    // The same account, that no longer reaches the project.
    as({ role: "developer" });
    expect(await waiting()).toEqual([]);
  });

  it("makes the merge once authorised, and tells the assistant", async () => {
    const id = await askMerge();
    asPerson();
    const { body } = await answer(id, "authorize").expect(200);
    expect(body).toMatchObject({ state: "done", result: { commit: head("dev") } });
    expect(await waiting()).toEqual([]);
    asKey();
    const { body: told } = await api().get(path(id)).expect(200);
    expect(told).toEqual(body);
  });

  it("is not answered with a key, even the one that asks", async () => {
    const id = await askMerge();
    const before = head("dev");
    await answer(id, "authorize").expect(403);
    await answer(id, "refuse").expect(403);
    await api().get("/confirmations").expect(403);
    expect(head("dev")).toBe(before);
    expect((await api().get(path(id)).expect(200)).body.state).toBe("waiting");
  });

  it("does not exist for another account, nor under another project", async () => {
    const id = await askMerge();
    as({ id: OTHER });
    await answer(id, "authorize").expect(404);
    await api().get(path(id)).expect(404);
    asPerson();
    await api().post(`/projects/${OTHER}/confirmations/${id}/authorize`).expect(404);
    expect(await waiting()).toHaveLength(1);
  });

  it("acts once for two clicks at the same time", async () => {
    const id = await askMerge();
    asPerson();
    const merges = vi.spyOn(executor, "mergeBranches");
    const both = await Promise.all([answer(id, "authorize"), answer(id, "authorize")]);
    expect(both.map((one) => one.status)).toEqual([200, 200]);
    expect(merges).toHaveBeenCalledTimes(1);
    expect((await answer(id, "authorize").expect(200)).body.state).toBe("done");
    expect(merges).toHaveBeenCalledTimes(1);
  });

  it("does nothing once refused, and is not asked again for the same action", async () => {
    const id = await askMerge();
    const before = head("dev");
    asPerson();
    expect((await answer(id, "refuse").expect(200)).body.state).toBe("refused");
    expect((await answer(id, "authorize").expect(200)).body.state).toBe("refused");
    asKey();
    const { body } = await on.merge("work", "dev", { askConfirmation: true }).expect(409);
    expect(body.confirmationId).toBe(id);
    asPerson();
    expect(await waiting()).toEqual([]);
    expect(head("dev")).toBe(before);
    // Past the time it would have waited, the person may be asked again.
    asKey();
    later(16);
    const { body: again } = await on.merge("work", "dev", { askConfirmation: true }).expect(409);
    expect(again.confirmationId).not.toBe(id);
  });

  it("ends after 15 minutes", async () => {
    const id = await askMerge();
    const before = head("dev");
    asPerson();
    later(16);
    expect(await waiting()).toEqual([]);
    expect((await answer(id, "authorize").expect(200)).body.state).toBe("expired");
    expect(head("dev")).toBe(before);
    later(20);
    await api().get(path(id)).expect(404);
  });

  it("does nothing when a branch moved since", async () => {
    const id = await askMerge();
    await change("work", { "orders.md": "orders 2\n" });
    const before = head("dev");
    asPerson();
    const { body } = await answer(id, "authorize").expect(200);
    expect(body).toMatchObject({ state: "stale", failure: { problem: "branch_moved" } });
    expect(head("dev")).toBe(before);
  });

  it("does nothing when a warning nobody saw came since", async () => {
    const id = await askMerge();
    on.warnOf(LOSS, { ...LOSS, column: "note" });
    const before = head("dev");
    asPerson();
    const { body } = await answer(id, "authorize").expect(200);
    expect(body).toMatchObject({ state: "stale", failure: { problem: "confirmation_stale" } });
    expect(head("dev")).toBe(before);
  });

  it("says what failed when the action does not go through", async () => {
    const id = await askMerge();
    asPerson();
    vi.spyOn(executor, "mergeBranches").mockRejectedValue(new Error("a detail of the tool"));
    const { body } = await answer(id, "authorize").expect(200);
    expect(body).toMatchObject({ state: "failed", failure: { problem: "unexpected" } });
    expect(JSON.stringify(body)).not.toContain("a detail of the tool");
  });

  it("keeps at most 20 requests of an account: the oldest makes room", async () => {
    await on.save("src/pay.ts", SECRET_LINE);
    await checked("work", {}, true);
    asKey();
    const ids: string[] = [];
    for (let at = 0; at < 21; at += 1) {
      const { body } = await on
        .commit(["src/pay.ts"], { message: `feat: change ${at}`, askConfirmation: true })
        .expect(409);
      ids.push(body.confirmationId);
    }
    asPerson();
    const shown = (await waiting()).map((one: { id: string }) => one.id);
    expect(shown).toEqual(ids.slice(1));
  });

  describe("for a commit", () => {
    async function askCommit() {
      await on.save("src/pay.ts", SECRET_LINE);
      await checked("work", { status: "failed" }, true);
      asKey();
      const { body } = await on
        .commit(["src/pay.ts"], { askConfirmation: true, reported: ["pay.ts line 1: unused"] })
        .expect(409);
      return body.confirmationId as string;
    }

    it("shows the secret, the checks and what the assistant reports, then commits", async () => {
      const id = await askCommit();
      asPerson();
      const [one] = await waiting();
      expect(one.warnings.map((warning: { kind: string }) => warning.kind)).toEqual([
        "secrets",
        "checks_failed",
        "reported",
      ]);
      expect(JSON.stringify(one)).not.toContain("a1B2c3D4");
      const { body } = await answer(id, "authorize").expect(200);
      expect(body).toMatchObject({ state: "done", result: { commit: head("work") } });
    });

    it("does nothing when a draft was saved since", async () => {
      const id = await askCommit();
      const before = head("work");
      asPerson();
      await api()
        .put(`/projects/${projectId()}/repository/drafts`)
        .send({
          branch: "work",
          path: "src/pay.ts",
          content: `${SECRET_LINE}// more\n`,
          encoding: "utf-8",
          base: head("work"),
          baseSha: null,
        })
        .expect(200);
      const { body } = await answer(id, "authorize").expect(200);
      expect(body).toMatchObject({ state: "stale", failure: { problem: "confirmation_stale" } });
      expect(head("work")).toBe(before);
    });

    it("is held by what the assistant reports alone, though the API found nothing", async () => {
      await on.save("a.md", "# A\n");
      await checked("work", {}, true);
      asKey();
      const { body } = await on.commit(["a.md"], { reported: ["a.md: broken link"] }).expect(409);
      expect(body.warnings).toEqual([{ kind: "reported", problems: ["a.md: broken link"] }]);
    });
  });

  it("deploys Dev past its hold once authorised, on the commit that was shown", async () => {
    await on.deploy({});
    on.hold(head("dev"));
    asKey();
    const { body } = await on.deploy({ anyway: true, askConfirmation: true });
    asPerson();
    expect((await waiting())[0].action).toEqual({
      kind: "deploy",
      branch: "dev",
      commit: head("dev"),
    });
    const { body: done } = await answer(body.confirmationId, "authorize").expect(200);
    expect(done).toMatchObject({ state: "done", result: { jobId: expect.any(String) } });
    // For that commit alone: the executor holds one made since.
    expect(executor.deploysAnyway.at(-1)).toBe(head("dev"));
  });

  it("keeps a protected environment out of reach, asked or not", async () => {
    asKey();
    const { body } = await on.merge("work", "main", { askConfirmation: true });
    expect(body.problem).toBe("branch_protected");
    asPerson();
    expect(await waiting()).toEqual([]);
  });
});
