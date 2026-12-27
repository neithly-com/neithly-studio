import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { promisify } from "node:util";

import { afterEach, describe, expect, it } from "vitest";

import { type Updating, updaterServer } from "#src/server";

const SECRET = "a-secret-of-some-length";
const servers: Server[] = [];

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

/** What Docker runs in a container of the image to know its health. */
function healthCheckOfTheImage() {
  const dockerfile = readFileSync(new URL("../../../Dockerfile", import.meta.url), "utf8");
  const [, command] = /HEALTHCHECK [^\n]*\\\n\s*CMD (\[.*\])/.exec(dockerfile) ?? [];
  const [, , script] = JSON.parse(command ?? "[]") as string[];
  return script!;
}

describe("the health of the updater", () => {
  it("answers without the secret, and says nothing else", async () => {
    const call = await start({ run: async () => ({}) });

    const response = await call("GET", "/health", null);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
  });

  // The updater runs the tool's image, so Docker asks it the health check of that image.
  it("passes the health check of the image, which fails when neither it nor the tool answers", async () => {
    const script = healthCheckOfTheImage();
    const server = updaterServer(SECRET, { run: async () => ({}) });
    servers.push(server);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;
    // No tool in the container of the updater: port 1 stands for the closed port 3000.
    const check = () =>
      promisify(execFile)(process.execPath, ["-e", script.replace("ok(3000)", "ok(1)")], {
        env: { PORT: String(port) },
      });

    await expect(check()).resolves.toBeDefined();
    server.close();
    server.closeAllConnections();
    await expect(check()).rejects.toMatchObject({ code: 1 });
  });

  // A new version is kept when it is healthy: one whose executor does not run opens no project.
  it.each([
    { api: 200, executor: 200, healthy: true },
    { api: 200, executor: 503, healthy: false },
    { api: 200, executor: undefined, healthy: false },
    { api: 503, executor: 200, healthy: false },
  ])("is that of the API ($api) and of the executor ($executor)", async (one) => {
    const portOf = async (status: number | undefined) => {
      // Port 1 stands for a service that does not listen.
      if (status === undefined) return 1;
      const server = createServer((_, response) => response.writeHead(status).end());
      servers.push(server);
      await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
      return (server.address() as AddressInfo).port;
    };
    const script = healthCheckOfTheImage()
      .replace("ok(3000)", `ok(${await portOf(one.api)})`)
      .replace("ok(3200)", `ok(${await portOf(one.executor)})`);
    // The updater is not in the container of the tool: its port is closed.
    const check = promisify(execFile)(process.execPath, ["-e", script], { env: { PORT: "1" } });
    if (one.healthy) await expect(check).resolves.toBeDefined();
    else await expect(check).rejects.toMatchObject({ code: 1 });
  });
});
