import { afterEach, describe, expect, it, vi } from "vitest";

import { refuseOlder, startOf } from "#scripts/release";

describe("refuseOlder", () => {
  it("lets through the newest promotion released, which a run again releases once more", () => {
    const releases = [{ body: "notes\n\nPromotion: #854\nPromotion: #900" }];
    expect(() => refuseOlder(releases, 900)).not.toThrow();
    expect(() => refuseOlder(releases, 899)).toThrow("#899 is older than #900");
  });
});

describe("startOf", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("walks back at most twenty promotions, whatever the history holds", async () => {
    const merges = Array.from({ length: 25 }, (_, index) => `m${25 - index}`);
    vi.stubGlobal("fetch", async (url: string) => {
      const path = new URL(url).pathname.replace("/repos/owner/tool/", "");
      if (path === "contents/.github/workflows/release.yml") return Response.json({});
      const sha = path.replace("commits/", "");
      const at = merges.indexOf(sha);
      return Response.json({
        sha,
        commit: { message: `Merge pull request #${at + 100} from a/staging` },
        parents: [{ sha: merges[at + 1] ?? "root" }, { sha: `head${at}` }],
      });
    });

    const { covered } = await startOf("owner/tool", "m25", []);

    expect(covered).toHaveLength(20);
  });
});
