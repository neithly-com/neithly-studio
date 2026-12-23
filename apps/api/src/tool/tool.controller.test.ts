import request from "supertest";
import { describe, expect, it, onTestFinished } from "vitest";

import { startApp } from "#src/testing";
import { TOOL_STATFS } from "#src/tool/tool-disk.service";
import { TOOL_FETCH } from "#src/tool/tool-version.service";

describe("GET /tool/version", () => {
  it("serves the version of the tool and the newer one, from GitHub", async () => {
    const asked: string[] = [];
    const app = await startApp({
      env: { TOOL_VERSION: "v2026.12.20", TOOL_COMMIT: "a".repeat(40), TOOL_CHANNEL: "main" },
      override: (builder) =>
        builder.overrideProvider(TOOL_FETCH).useValue(async (url: string) => {
          asked.push(url);
          return Response.json({
            tag_name: "v2026.12.21",
            html_url: "https://github.com/neithly-com/neithly-studio/releases/tag/v2026.12.21",
            published_at: "2026-12-21T08:00:00Z",
            body: "Notes",
          });
        }),
    });
    onTestFinished(() => app.close());
    const { body } = await request(app.getHttpServer()).get("/tool/version").expect(200);
    expect(body).toMatchObject({
      version: "v2026.12.20",
      channel: "main",
      check: "available",
      latest: { version: "v2026.12.21", notes: "Notes" },
    });
    expect(asked).toEqual([
      "https://api.github.com/repos/neithly-com/neithly-studio/releases/latest",
      // The image of the release must be out before it is announced.
      "https://ghcr.io/token?service=ghcr.io&scope=repository:neithly-com/neithly-studio:pull",
      "https://ghcr.io/v2/neithly-com/neithly-studio/manifests/v2026.12.21",
    ]);
  });

  it("says the tool built from its source, without asking GitHub", async () => {
    const app = await startApp({
      override: (builder) =>
        builder.overrideProvider(TOOL_FETCH).useValue(() => {
          throw new Error("GitHub must not be asked");
        }),
    });
    onTestFinished(() => app.close());
    const { body } = await request(app.getHttpServer()).get("/tool/version").expect(200);
    expect(body).toMatchObject({ check: "source", version: null, image: null });
  });
});

describe("GET /tool/disk", () => {
  const read = async (statfs: () => Promise<unknown>) => {
    const app = await startApp({
      override: (builder) => builder.overrideProvider(TOOL_STATFS).useValue(statfs),
    });
    onTestFinished(() => app.close());
    const { body } = await request(app.getHttpServer()).get("/tool/disk").expect(200);
    return body as unknown;
  };
  const free = (bytes: number) => async () => ({ bavail: bytes, blocks: 4e10, bsize: 1 });

  it.each([
    [2e9, "ok"],
    [2e9 - 1, "low"],
    [5e8, "low"],
    [5e8 - 1, "full"],
    [0, "full"],
  ])("says %i bytes free are %s", async (bytes, level) => {
    expect(await read(free(bytes))).toEqual({ level, free: bytes, total: 4e10 });
  });

  it("warns of nothing when the disk cannot be read", async () => {
    const body = await read(async () => {
      throw new Error("no such folder");
    });
    expect(body).toEqual({ level: "ok", free: null, total: null });
  });
});
