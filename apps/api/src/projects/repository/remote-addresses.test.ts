import { randomUUID } from "node:crypto";
import type { LookupFunction } from "node:net";

import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { LOOKUP } from "#src/projects/environments/addresses";
import { ExecutorClient } from "#src/projects/repository/executor-client";
import { FakeExecutor } from "#src/projects/repository/executor.fixture";
import { startApp } from "#src/testing";

const SECRET = "ab".repeat(32);
const TOKEN = "ghp_a-token-of-the-tests-1234";

// Where a name leads, as the tests give it: the system's resolver is never asked.
const lookupOfTests: LookupFunction = (hostname, _options, callback) => {
  const address = hostname === "git.internal.test" ? "10.1.2.3" : "93.184.216.34";
  (callback as (error: null, found: { address: string; family: number }[]) => void)(null, [
    { address, family: 4 },
  ]);
};

describe("the remote a project is linked to", () => {
  const executor = new FakeExecutor();
  const apps: Record<"any" | "public", INestApplication> = {} as never;

  beforeAll(async () => {
    for (const policy of ["any", "public"] as const) {
      apps[policy] = await startApp({
        env: { ENVIRONMENT_KEYS_SECRET: SECRET, ENVIRONMENT_ADDRESSES: policy },
        override: (builder) =>
          builder
            .overrideProvider(ExecutorClient)
            .useValue(executor)
            .overrideProvider(LOOKUP)
            .useValue(lookupOfTests),
      });
    }
  });

  beforeEach(() => executor.reset());

  afterAll(async () => {
    await Promise.all(Object.values(apps).map((app) => app.close()));
  });

  const api = (policy: "any" | "public") => request(apps[policy].getHttpServer());

  async function newProject(policy: "any" | "public") {
    const { body } = await api(policy)
      .post("/projects")
      .send({
        name: `Remote ${randomUUID().slice(0, 8)}`,
        applications: [{ slug: "shop", name: "Boutique", type: "api" }],
      })
      .expect(201);
    return body.id as string;
  }

  const link = async (policy: "any" | "public", url: string) => {
    const id = await newProject(policy);
    await api(policy).put(`/projects/${id}/repository`).send({ start: "empty" }).expect(201);
    executor.remotes.set(url, { defaultBranch: "main", branches: new Map(), token: TOKEN });
    return api(policy).put(`/projects/${id}/repository/remote`).send({ url, token: TOKEN });
  };

  const reached = () => executor.calls.some((call) => call.action === "linkRemote");

  it.each([
    ["an address the platform never connects to", "any", "https://169.254.169.254/team/shop.git"],
    ["the same, written as a name that leads to it", "any", "https://[::ffff:a9fe:a9fe]/shop.git"],
    [
      "a private address, under ENVIRONMENT_ADDRESSES=public",
      "public",
      "https://10.0.0.5/shop.git",
    ],
    ["this server, under public", "public", "https://127.0.0.1:8443/shop.git"],
    [
      "a name that leads to a private address, under public",
      "public",
      "https://git.internal.test/shop.git",
    ],
  ] as const)("is not linked to %s", async (_name, policy, url) => {
    const { status, body } = await link(policy, url);
    expect(status).toBe(424);
    expect(body.problem).toBe("remote_unreachable");
    expect(body.message).toContain("does not connect to");
    expect(reached()).toBe(false);
  });

  it("is not made from such a remote either", async () => {
    const url = "https://10.0.0.5/team/shop.git";
    executor.remotes.set(url, { defaultBranch: "main", branches: new Map(), token: TOKEN });
    const id = await newProject("public");
    const { body } = await api("public")
      .put(`/projects/${id}/repository`)
      .send({ start: "remote", remote: { url, token: TOKEN } })
      .expect(424);
    expect(body.problem).toBe("remote_unreachable");
    expect(executor.workspaces.has(id)).toBe(false);
  });

  it("is not made empty and then linked to such a remote either", async () => {
    const id = await newProject("public");
    const { status, body } = await api("public")
      .put(`/projects/${id}/repository`)
      .send({ start: "empty", remote: { url: "https://10.0.0.5/team/shop.git", token: TOKEN } });
    expect(status).toBe(424);
    expect(body.problem).toBe("remote_unreachable");
    expect(executor.workspaces.has(id)).toBe(false);
  });

  it("still goes to an internal git server when the setting lets private addresses through", async () => {
    for (const url of ["https://10.0.0.5/shop.git", "https://git.internal.test/shop.git"]) {
      expect((await link("any", url)).status).toBe(200);
      expect(reached()).toBe(true);
      executor.reset();
    }
  });

  it("leaves a name that does not resolve to the executor, which tells it cannot reach it", async () => {
    expect((await link("public", "https://git.example.com/team/shop.git")).status).toBe(200);
    expect(reached()).toBe(true);
  });
});
