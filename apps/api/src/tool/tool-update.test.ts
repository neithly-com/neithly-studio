import request from "supertest";
import { describe, expect, it, onTestFinished } from "vitest";

import { SessionReader } from "#src/accounts/signed-in.guard";
import { startApp, TEST_ACCOUNT } from "#src/testing";
import { TOOL_FETCH } from "#src/tool/tool-version.service";

const UPDATER = { UPDATER_URL: "http://updater:3300", UPDATER_SECRET: "a-secret-of-some-length" };

interface Asked {
  url: string;
  method: string | undefined;
  authorization: string | null;
}

async function start(
  answer: (asked: Asked) => Response | Promise<Response>,
  { env = UPDATER as Record<string, string>, role = "admin" as string } = {},
) {
  const asked: Asked[] = [];
  const app = await startApp({
    env,
    override: (builder) =>
      builder
        .overrideProvider(TOOL_FETCH)
        .useValue(async (url: string, init?: RequestInit) => {
          const call = {
            url,
            method: init?.method,
            authorization: new Headers(init?.headers).get("authorization"),
          };
          asked.push(call);
          return answer(call);
        })
        .overrideProvider(SessionReader)
        .useValue({ read: async () => ({ ...TEST_ACCOUNT, role }) }),
  });
  onTestFinished(() => app.close());
  return { server: app.getHttpServer(), asked };
}

describe("GET /tool/update", () => {
  it("says there is no updater, without asking anyone", async () => {
    const { server, asked } = await start(
      () => {
        throw new Error("nobody must be asked");
      },
      { env: {} },
    );

    const { body } = await request(server).get("/tool/update").expect(200);

    expect(body).toMatchObject({ enabled: false, reachable: false, state: null });
    expect(asked).toEqual([]);
  });

  it("gives where the update is, as the updater says it, with its secret", async () => {
    const { server, asked } = await start(() =>
      Response.json({
        state: "finished",
        outcome: "rolled_back",
        reason: "unhealthy",
        detail: "The new version is not healthy",
        backup: "2026-12-20T11-30-00Z.tar",
        startedAt: "2026-12-20T11:30:00.000Z",
        finishedAt: "2026-12-20T11:36:00.000Z",
        unknown: "left out",
      }),
    );

    const { body } = await request(server).get("/tool/update").expect(200);

    expect(body).toEqual({
      enabled: true,
      reachable: true,
      state: "finished",
      step: null,
      outcome: "rolled_back",
      reason: "unhealthy",
      detail: "The new version is not healthy",
      backup: "2026-12-20T11-30-00Z.tar",
      startedAt: "2026-12-20T11:30:00.000Z",
      finishedAt: "2026-12-20T11:36:00.000Z",
    });
    expect(asked).toEqual([
      {
        url: "http://updater:3300/status",
        method: "GET",
        authorization: `Bearer ${UPDATER.UPDATER_SECRET}`,
      },
    ]);
  });

  it("reads a word of the updater it does not know as nothing", async () => {
    const { server } = await start(() => Response.json({ state: "weird", outcome: "exploded" }));

    const { body } = await request(server).get("/tool/update").expect(200);

    expect(body).toMatchObject({ state: null, outcome: null });
  });

  it("says the updater does not answer, as a state and not as an error", async () => {
    const { server } = await start(() => {
      throw new Error("ECONNREFUSED");
    });

    const { body } = await request(server).get("/tool/update").expect(200);

    expect(body).toMatchObject({ enabled: true, reachable: false });
  });
});

describe("POST /tool/update", () => {
  it("starts the update for an admin, and answers 202", async () => {
    const { server, asked } = await start(() =>
      Response.json({ state: "running", startedAt: "2026-12-20T11:30:00.000Z" }, { status: 202 }),
    );

    const { body } = await request(server).post("/tool/update").expect(202);

    expect(body).toMatchObject({ state: "running", reachable: true });
    expect(asked.map(({ url, method }) => [method, url])).toEqual([
      ["POST", "http://updater:3300/update"],
    ]);
  });

  it.each(["developer", "reader"])("refuses a %s, and does not ask the updater", async (role) => {
    const { server, asked } = await start(() => Response.json({}), { role });

    await request(server).post("/tool/update").expect(403);

    expect(asked).toEqual([]);
  });

  it("says 409 while an update runs, and 503 with no updater or one that does not answer", async () => {
    const running = await start(() => Response.json({ error: "already_running" }, { status: 409 }));
    await request(running.server).post("/tool/update").expect(409);

    const none = await start(() => Response.json({}), { env: {} });
    await request(none.server).post("/tool/update").expect(503);
    expect(none.asked).toEqual([]);

    const down = await start(() => {
      throw new Error("ECONNREFUSED");
    });
    await request(down.server).post("/tool/update").expect(503);

    const refused = await start(() => new Response("no", { status: 401 }));
    await request(refused.server).post("/tool/update").expect(503);
  });
});
