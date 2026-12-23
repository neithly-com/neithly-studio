import type { ToolVersion } from "@repo/schemas";
import { describe, expect, it } from "vitest";

import { apiEnv } from "#src/env";
import type { Fetch } from "#src/extensions/github";
import {
  CHECKED_FOR,
  FAILED_FOR,
  TOOL_REPOSITORY,
  ToolVersionService,
} from "#src/tool/tool-version.service";

const RUNNING = "a".repeat(40);
const NEWER = "b".repeat(40);
const API = `https://api.github.com/repos/${TOOL_REPOSITORY}`;
const NEEDED = {
  NODE_ENV: "test",
  DATABASE_URL: "postgres://app_rw:app_rw@localhost:5432/app",
  VALKEY_URL: "redis://localhost:6379/0",
};

const release = (tag: string) => ({
  tag_name: tag,
  html_url: `https://github.com/${TOOL_REPOSITORY}/releases/tag/${tag}`,
  published_at: "2026-12-21T08:00:00Z",
  body: "### Features\n\n- **web**: something new (#1)\n",
});

/** GitHub as `answers` gives it, by path under the repository; what was asked, in order. */
function gitHub(answers: Record<string, () => Response | Promise<Response>>) {
  const asked: string[] = [];
  const get: Fetch = async (url) => {
    // The registry: the image of every release is there unless a test says it is not.
    if (url.startsWith("https://ghcr.io/token")) return Response.json({ token: "t" });
    if (url.startsWith("https://ghcr.io/v2/")) {
      return answers["image"] ? answers["image"]() : new Response("{}", { status: 200 });
    }
    asked.push(url.replace(`${API}/`, ""));
    const answer = answers[url.replace(`${API}/`, "")];
    return answer ? answer() : new Response("", { status: 404 });
  };
  return { asked, get };
}

function service(env: Record<string, string>, get: Fetch, clock = { now: 0 }) {
  return new ToolVersionService(apiEnv({ ...NEEDED, ...env }), get, () => clock.now);
}

const image = (channel: string, version = "v2026.12.20") => ({
  TOOL_VERSION: version,
  TOOL_COMMIT: RUNNING,
  TOOL_CHANNEL: channel,
});

describe("the version of the tool", () => {
  it("tells the release newer than the running one, with its notes and the image to pull", async () => {
    const { get } = gitHub({ "releases/latest": () => Response.json(release("v2026.12.21")) });
    const version = await service(image("main"), get).read();
    expect(version).toEqual<ToolVersion>({
      version: "v2026.12.20",
      commit: RUNNING,
      channel: "main",
      image: "ghcr.io/neithly-com/neithly-studio:latest",
      check: "available",
      checkedAt: new Date(0).toISOString(),
      latest: {
        version: "v2026.12.21",
        url: `https://github.com/${TOOL_REPOSITORY}/releases/tag/v2026.12.21`,
        publishedAt: "2026-12-21T08:00:00Z",
        notes: "### Features\n\n- **web**: something new (#1)",
        commits: [],
        ahead: null,
      },
    });
  });

  it("does not announce a release before its image is published", async () => {
    const { get } = gitHub({
      "releases/latest": () => Response.json(release("v2026.12.21")),
      image: () => new Response("", { status: 404 }),
    });
    const version = await service(image("main"), get).read();
    expect(version.check).toBe("current");
    expect(version.latest).toBeNull();
  });

  it("is current on the latest release, on an older one, and before any release", async () => {
    for (const latest of ["v2026.12.20", "v2026.12.19.2"]) {
      const { get } = gitHub({ "releases/latest": () => Response.json(release(latest)) });
      const version = await service(image("main"), get).read();
      expect(version).toMatchObject({ check: "current", latest: null });
    }
    const { get } = gitHub({});
    expect(await service(image("main"), get).read()).toMatchObject({ check: "current" });
  });

  it("orders the releases of a day by their number", async () => {
    const { get } = gitHub({ "releases/latest": () => Response.json(release("v2026.12.20.10")) });
    const version = await service(image("main", "v2026.12.20.9"), get).read();
    expect(version.latest?.version).toBe("v2026.12.20.10");
  });

  it("follows another branch by its commits, newest first", async () => {
    const commits = Array.from({ length: 25 }, (_, index) => ({
      sha: `${index}`.padStart(40, "c"),
      commit: {
        message: `feat: change ${index}\n\nThe body.`,
        committer: { date: "2026-12-21T09:00:00Z" },
      },
    }));
    commits.push({
      sha: NEWER,
      commit: { message: "fix: the last one", committer: { date: "2026-12-21T10:00:00Z" } },
    });
    const { asked, get } = gitHub({
      [`compare/${RUNNING}...staging`]: () =>
        Response.json({ ahead_by: 26, html_url: "https://github.com/compare", commits }),
    });
    const version = await service(image("staging", RUNNING.slice(0, 7)), get).read();
    expect(asked).toEqual([`compare/${RUNNING}...staging`]);
    expect(version).toMatchObject({
      image: "ghcr.io/neithly-com/neithly-studio:staging",
      check: "available",
      latest: {
        version: NEWER.slice(0, 7),
        publishedAt: "2026-12-21T10:00:00Z",
        notes: null,
        ahead: 26,
      },
    });
    expect(version.latest?.commits).toHaveLength(20);
    expect(version.latest?.commits[0]).toEqual({ commit: "bbbbbbb", subject: "fix: the last one" });
    expect(version.latest?.commits[1]?.subject).toBe("feat: change 24");
  });

  it("is current on the head of its branch", async () => {
    const { get } = gitHub({
      [`compare/${RUNNING}...dev`]: () =>
        Response.json({ ahead_by: 0, html_url: "https://github.com/compare", commits: [] }),
    });
    expect(await service(image("dev"), get).read()).toMatchObject({ check: "current" });
  });

  it("follows UPDATE_CHANNEL over the branch of the image", async () => {
    const { asked, get } = gitHub({});
    const version = await service({ ...image("main"), UPDATE_CHANNEL: "staging" }, get).read();
    expect(asked).toEqual([`compare/${RUNNING}...staging`]);
    expect(version.channel).toBe("staging");
  });

  it("asks nothing when turned off, or when it does not know its version", async () => {
    const { asked, get } = gitHub({});
    expect(await service({ ...image("main"), UPDATE_CHECK: "off" }, get).read()).toMatchObject({
      check: "off",
      latest: null,
      checkedAt: null,
    });
    expect(await service({}, get).read()).toEqual<ToolVersion>({
      version: null,
      commit: null,
      channel: "main",
      image: null,
      check: "source",
      checkedAt: null,
      latest: null,
    });
    expect(asked).toEqual([]);
  });

  it("reads offline, an error of GitHub or an unknown branch as unreachable, never as an error", async () => {
    const failures: (() => Response | Promise<Response>)[] = [
      () => Promise.reject(new TypeError("fetch failed")),
      () => new Response("", { status: 403 }),
      () => new Response("", { status: 500 }),
    ];
    for (const failure of failures) {
      const { get } = gitHub({ "releases/latest": failure });
      expect(await service(image("main"), get).read()).toMatchObject({
        check: "unreachable",
        latest: null,
      });
    }
    const { get } = gitHub({});
    expect(await service(image("nope"), get).read()).toMatchObject({ check: "unreachable" });
  });

  it("asks once a day, and again an hour after a failure", async () => {
    const clock = { now: 0 };
    let down = true;
    const { asked, get } = gitHub({
      "releases/latest": () =>
        down ? Promise.reject(new TypeError("offline")) : Response.json(release("v2026.12.21")),
    });
    const tool = service(image("main"), get, clock);
    expect((await tool.read()).check).toBe("unreachable");
    down = false;
    clock.now = FAILED_FOR - 1;
    expect((await tool.read()).check).toBe("unreachable");
    clock.now = FAILED_FOR;
    expect(await tool.read()).toMatchObject({
      check: "available",
      checkedAt: new Date(FAILED_FOR).toISOString(),
    });
    clock.now = FAILED_FOR + CHECKED_FOR - 1;
    await tool.read();
    expect(asked).toHaveLength(2);
    clock.now = FAILED_FOR + CHECKED_FOR;
    await tool.read();
    expect(asked).toHaveLength(3);
  });

  it("makes one request for the visits that come together", async () => {
    let answer!: (response: Response) => void;
    const { asked, get } = gitHub({
      "releases/latest": () => new Promise<Response>((resolve) => (answer = resolve)),
    });
    const tool = service(image("main"), get);
    const visits = [tool.read(), tool.read(), tool.read()];
    await expect.poll(() => asked.length).toBe(1);
    answer(Response.json(release("v2026.12.21")));
    for (const visit of await Promise.all(visits)) expect(visit.check).toBe("available");
    expect(asked).toHaveLength(1);
  });
});
