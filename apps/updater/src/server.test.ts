import type { AddressInfo } from "node:net";

import { afterEach, describe, expect, it } from "vitest";

import { type Updating, updaterServer } from "#src/server";

const SECRET = "a-secret-of-some-length";
const servers: ReturnType<typeof updaterServer>[] = [];

afterEach(() => {
  for (const server of servers.splice(0)) server.close();
});

async function start(updating: Updating) {
  const server = updaterServer(SECRET, updating, () => new Date("2026-12-20T11:30:00Z"));
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return (method: string, path: string, secret: string | null = SECRET) =>
    fetch(`${base}${path}`, {
      method,
      headers: secret === null ? {} : { authorization: `Bearer ${secret}` },
    });
}

describe("the server of the updater", () => {
  it("refuses a call without the secret, or with another", async () => {
    const call = await start({ run: async () => ({}) });

    expect((await call("GET", "/status", null)).status).toBe(401);
    expect((await call("POST", "/update", "another-secret-of-length")).status).toBe(401);
  });

  it("starts an update at once, says it runs, refuses a second, and says how it ended", async () => {
    let finish: (value: object) => void = () => {};
    const call = await start({
      run: (report) => {
        report({ step: "pulling" });
        return new Promise((resolve) => (finish = resolve));
      },
    });

    expect(await (await call("GET", "/status")).json()).toEqual({ state: "idle" });
    const started = await call("POST", "/update");
    expect(started.status).toBe(202);
    expect(await (await call("GET", "/status")).json()).toMatchObject({
      state: "running",
      step: "pulling",
      startedAt: "2026-12-20T11:30:00.000Z",
    });
    expect((await call("POST", "/update")).status).toBe(409);

    finish({ outcome: "updated", backup: "a.tar" });
    await expect
      .poll(async () => (await (await call("GET", "/status")).json()) as unknown)
      .toMatchObject({ state: "finished", outcome: "updated", backup: "a.tar" });
    // Another can start once it is over.
    expect((await call("POST", "/update")).status).toBe(202);
  });

  it("says an update that threw failed, with its reason", async () => {
    const call = await start({
      run: async () => {
        throw new Error("boom");
      },
    });

    await call("POST", "/update");

    await expect
      .poll(async () => (await (await call("GET", "/status")).json()) as unknown)
      .toMatchObject({
        state: "finished",
        outcome: "failed",
        reason: "unexpected",
        detail: "boom",
      });
  });

  it("settles a cut update as it starts, and refuses another meanwhile", async () => {
    let finish: (value: object) => void = () => {};
    const call = await start({
      run: async () => ({}),
      resume: () => new Promise((resolve) => (finish = resolve)),
    });

    expect((await call("POST", "/update")).status).toBe(409);
    finish({ outcome: "rolled_back", reason: "interrupted" });
    await expect
      .poll(async () => (await (await call("GET", "/status")).json()) as unknown)
      .toMatchObject({ state: "finished", outcome: "rolled_back" });
  });

  it("says nothing ran when no update was cut", async () => {
    const call = await start({ run: async () => ({}), resume: async () => undefined });

    await expect
      .poll(async () => (await (await call("GET", "/status")).json()) as unknown)
      .toEqual({ state: "idle" });
  });
});
