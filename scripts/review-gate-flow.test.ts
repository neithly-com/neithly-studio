import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CONTEXT, report } from "#scripts/review-gate";

const HEAD = "c0ffee";
const OLD = "0ldc0de";
const APPROVED = "Approved by reviewer: no blocking issue.";
const BLOCKED = "Blocked by reviewer: 1 blocking issue.";

type Fake = { reviews: unknown[]; permissions: Record<string, string>; statuses: unknown[] };

/** A GitHub that answers the three reads of the gate and records what it is told to write. */
function fakeGitHub({ reviews, permissions, statuses }: Fake) {
  const written: { path: string; body: { state: string; context: string } }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const path = url.replace("https://api.github.com/", "");
      if (init?.method === "POST") {
        written.push({ path, body: JSON.parse(init.body as string) });
        // GitHub keeps the last status of a context.
        statuses.splice(0, statuses.length, {
          context: CONTEXT,
          state: JSON.parse(init.body as string).state,
        });
        return Response.json({});
      }
      if (path.includes("/reviews")) return Response.json(path.includes("page=1") ? reviews : []);
      if (path.includes("/collaborators/")) {
        const login = path.split("/collaborators/")[1]!.split("/")[0]!;
        return Response.json({ permission: permissions[login] ?? "none" });
      }
      if (path.includes("/status")) return Response.json({ statuses });
      throw new Error(`unexpected ${path}`);
    }),
  );
  return written;
}

const pull = { number: 7, head: { sha: HEAD }, base: { ref: "dev" } };

function review(login: string, body: string, over: Record<string, unknown> = {}) {
  return { user: { login }, body, state: "COMMENTED", commit_id: HEAD, ...over };
}

/** The refusal of GitHub when the hourly quota is used up. */
function outOfQuota(reset: string) {
  return Response.json(
    { message: "API rate limit exceeded for installation." },
    {
      status: 403,
      headers: {
        "x-ratelimit-remaining": "0",
        "x-ratelimit-reset": String(Date.parse(reset) / 1000),
      },
    },
  );
}

describe("the gate, as it reads and writes GitHub", () => {
  beforeEach(() => {
    vi.spyOn(console, "log").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("writes a success on the last commit for the approval of someone who can push", async () => {
    const written = fakeGitHub({
      reviews: [review("gate-writer", APPROVED)],
      permissions: { "gate-writer": "write" },
      statuses: [],
    });
    await report("o/r", pull);
    expect(written).toEqual([
      {
        path: `repos/o/r/statuses/${HEAD}`,
        body: expect.objectContaining({ state: "success", context: CONTEXT }),
      },
    ]);
  });

  it("gives no success to the approval of someone who cannot push", async () => {
    const written = fakeGitHub({
      reviews: [review("gate-reader", APPROVED), review("gate-nobody", APPROVED)],
      permissions: { "gate-reader": "read" },
      statuses: [],
    });
    await report("o/r", pull);
    expect(written.map((w) => w.body.state)).not.toContain("success");
  });

  it("trusts no bot but the one of the reviewer", async () => {
    const written = fakeGitHub({
      reviews: [review("some-app[bot]", APPROVED)],
      permissions: {},
      statuses: [],
    });
    await report("o/r", pull);
    expect(written.map((w) => w.body.state)).not.toContain("success");
    const signed = fakeGitHub({
      reviews: [review("eunbi-the-ferret[bot]", APPROVED)],
      permissions: {},
      statuses: [],
    });
    await report("o/r", pull);
    expect(signed.map((w) => w.body.state)).toEqual(["success"]);
  });

  it("gives no success for an approval of an older commit", async () => {
    const written = fakeGitHub({
      reviews: [review("gate-writer", APPROVED, { commit_id: OLD })],
      permissions: { "gate-writer": "write" },
      statuses: [{ context: CONTEXT, state: "success" }],
    });
    await report("o/r", pull);
    // The status the commit has says "approved": the reviews of the old one must turn it down.
    expect(written.map((w) => w.body.state)).toEqual(["failure"]);
  });

  it("turns a success into a refusal when the last verdict blocks", async () => {
    const written = fakeGitHub({
      reviews: [review("gate-writer", APPROVED), review("gate-writer", BLOCKED)],
      permissions: { "gate-writer": "admin" },
      statuses: [{ context: CONTEXT, state: "success" }],
    });
    await report("o/r", pull);
    expect(written.map((w) => w.body.state)).toEqual(["failure"]);
  });

  it("writes on the commit the queue tests, and a refusal there even without a review", async () => {
    const written = fakeGitHub({ reviews: [], permissions: {}, statuses: [] });
    await report("o/r", pull, "beef");
    expect(written).toEqual([
      {
        path: "repos/o/r/statuses/beef",
        body: expect.objectContaining({ state: "failure", context: CONTEXT }),
      },
    ]);
  });

  it("writes nothing for a commit nobody reviewed, outside the queue", async () => {
    const written = fakeGitHub({ reviews: [], permissions: {}, statuses: [] });
    await report("o/r", pull);
    expect(written).toEqual([]);
  });

  it("waits for the quota to come back, writing nothing meanwhile, then reads the verdict", async () => {
    vi.useFakeTimers({ now: Date.parse("2026-12-27T03:53:37Z") });
    try {
      const written = fakeGitHub({
        reviews: [review("gate-writer", APPROVED)],
        permissions: { "gate-writer": "write" },
        statuses: [],
      });
      const answers = vi.mocked(fetch);
      answers.mockResolvedValueOnce(outOfQuota("2026-12-27T04:48:09Z"));
      const reported = report("o/r", pull);
      await vi.advanceTimersByTimeAsync(54 * 60_000);
      expect(answers).toHaveBeenCalledTimes(1);
      expect(written).toEqual([]);
      await vi.advanceTimersByTimeAsync(60_000);
      await reported;
      expect(written.map((w) => w.body.state)).toEqual(["success"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    ["the reading of the rights", "/collaborators/"],
    ["the reading of the status", "/status?"],
    ["the writing of the status", "/statuses/"],
  ])("never writes an approval read before %s waited for the quota", async (_, refused) => {
    vi.useFakeTimers({ now: Date.parse("2026-12-27T03:53:37Z") });
    try {
      const reviews = [review("late-writer", APPROVED)];
      const written = fakeGitHub({
        reviews,
        permissions: { "late-writer": "write" },
        statuses: [],
      });
      const answers = vi.mocked(fetch);
      const answer = answers.getMockImplementation()!;
      let used = false;
      answers.mockImplementation(async (url, init) => {
        if (used || !(url as string).includes(refused)) return answer(url, init);
        used = true;
        return outOfQuota("2026-12-27T04:48:09Z");
      });
      const reported = report("o/r", pull, "beef");
      await vi.advanceTimersByTimeAsync(30 * 60_000);
      expect(used).toBe(true);
      reviews.push(review("late-writer", BLOCKED));
      await vi.advanceTimersByTimeAsync(30 * 60_000);
      await reported;
      expect(written.map((w) => w.body.state)).toEqual(["failure"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("gives no success to someone who lost their rights while the writing waited", async () => {
    vi.useFakeTimers({ now: Date.parse("2026-12-27T03:53:37Z") });
    try {
      const permissions = { "former-writer": "write" };
      const written = fakeGitHub({
        reviews: [review("former-writer", APPROVED)],
        permissions,
        statuses: [],
      });
      const answers = vi.mocked(fetch);
      const answer = answers.getMockImplementation()!;
      let refused = false;
      answers.mockImplementation(async (url, init) => {
        if (refused || init?.method !== "POST") return answer(url, init);
        refused = true;
        permissions["former-writer"] = "read";
        return outOfQuota("2026-12-27T04:48:09Z");
      });
      const reported = report("o/r", pull);
      await vi.advanceTimersByTimeAsync(60 * 60_000);
      await reported;
      expect(refused).toBe(true);
      expect(written).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("approves nothing when GitHub refuses for another reason", async () => {
    const written = fakeGitHub({ reviews: [], permissions: {}, statuses: [] });
    vi.mocked(fetch).mockResolvedValueOnce(
      Response.json({ message: "Resource not accessible by integration" }, { status: 403 }),
    );
    await expect(report("o/r", pull)).rejects.toThrow("Resource not accessible");
    expect(written).toEqual([]);
  });
});
