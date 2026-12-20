import request from "supertest";
import { describe, expect, it, onTestFinished } from "vitest";

import { startApp } from "#src/testing";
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
            html_url: "https://github.com/neithly-com/nocode-platform/releases/tag/v2026.12.21",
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
      "https://api.github.com/repos/neithly-com/nocode-platform/releases/latest",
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
