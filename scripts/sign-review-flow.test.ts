import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { type PullRequest, sign } from "#scripts/sign-review";

const HEAD = "c0ffee";
const APPROVED = "Approved by reviewer: no blocking issue.";

function review(login: string, body: string, over: Record<string, unknown> = {}) {
  return {
    user: { login },
    body,
    state: "COMMENTED",
    commit_id: HEAD,
    html_url: "https://example.test/review",
    ...over,
  };
}

/** A GitHub with the reviews of one pull request; returns what the App was made to post. */
function fakeGitHub(reviews: unknown[], permissions: Record<string, string>) {
  const posted: Record<string, unknown>[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const path = url.replace("https://api.github.com/", "");
      if (init?.method === "POST") {
        posted.push(JSON.parse(init.body as string));
        return Response.json({});
      }
      if (path.includes("/reviews")) return Response.json(path.includes("page=1") ? reviews : []);
      if (path.includes("/collaborators/")) {
        const login = path.split("/collaborators/")[1]!.split("/")[0]!;
        return Response.json({ permission: permissions[login] ?? "none" });
      }
      throw new Error(`unexpected ${path}`);
    }),
  );
  return posted;
}

const pull: PullRequest = {
  number: 7,
  state: "open",
  base: { ref: "dev" },
  head: { sha: HEAD, repo: { full_name: "o/r" } },
};

describe("signing, as it reads and writes GitHub", () => {
  beforeEach(() => {
    vi.spyOn(console, "log").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("signs the verdict of an administrator on the last commit", async () => {
    const posted = fakeGitHub([review("sign-admin", APPROVED)], { "sign-admin": "admin" });
    await sign("t", "t", "o/r", pull);
    expect(posted).toEqual([
      expect.objectContaining({
        commit_id: HEAD,
        event: "APPROVE",
        body: expect.stringContaining("Approved by reviewer"),
      }),
    ]);
  });

  it("signs nothing for someone who can push without being an administrator", async () => {
    const posted = fakeGitHub([review("sign-writer", APPROVED)], { "sign-writer": "write" });
    await sign("t", "t", "o/r", pull);
    expect(posted).toEqual([]);
  });

  it("signs nothing for a verdict given on an older commit", async () => {
    const posted = fakeGitHub([review("sign-admin", APPROVED, { commit_id: "0ldc0de" })], {
      "sign-admin": "admin",
    });
    await sign("t", "t", "o/r", pull);
    expect(posted).toEqual([]);
  });

  it("signs nothing for a pull request from a fork", async () => {
    const posted = fakeGitHub([review("sign-admin", APPROVED)], { "sign-admin": "admin" });
    await sign("t", "t", "o/r", { ...pull, head: { sha: HEAD, repo: { full_name: "x/r" } } });
    expect(posted).toEqual([]);
  });

  it("signs nothing for a pull request that is closed, or aimed elsewhere than dev", async () => {
    const posted = fakeGitHub([review("sign-admin", APPROVED)], { "sign-admin": "admin" });
    await sign("t", "t", "o/r", { ...pull, state: "closed" });
    await sign("t", "t", "o/r", { ...pull, base: { ref: "main" } });
    expect(posted).toEqual([]);
  });
});
