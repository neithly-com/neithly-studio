import { lookup } from "node:dns";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

import type { RepositoryHost } from "@repo/schemas";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { apiEnv } from "#src/env";
import { BranchProtectionService } from "#src/projects/branches/branch-protection.service";
import { HostClient } from "#src/projects/repository/repository-hosts";
import type { RepositoryService } from "#src/projects/repository/repository.service";

// Whether the host of a remote protects a branch, asked of its API (#570, ADR 0057).

describe("the protection of a branch at its host", () => {
  const asked: { path: string; token: string | undefined }[] = [];
  // A GitHub Enterprise and a GitLab on this machine, each with one repository.
  const server = createServer((request, response) => {
    const path = request.url ?? "";
    const token = (request.headers["private-token"] ?? request.headers.authorization) as
      | string
      | undefined;
    asked.push({ path, token });
    const json = (status: number, body: unknown = {}) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(body));
    };
    if (path === "/api/v3/repos/team/shop/branches/main") return json(200, { protected: true });
    if (path === "/api/v3/repos/team/shop/branches/dev") return json(200, { protected: false });
    if (path === "/api/v3/repos/team/private/branches/main") return json(404);
    if (path === "/api/v3/repos/team/locked/branches/main") return json(403);
    if (path === "/api/v4/projects/team%2Fshop") return json(200, { id: 1 });
    if (path === "/api/v4/projects/team%2Fshop/protected_branches/main") return json(200);
    if (path === "/api/v4/projects/team%2Fshop/protected_branches/dev") return json(404);
    return json(404);
  });
  let origin: string;
  const clients: HostClient[] = [];

  beforeAll(async () => {
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(async () => {
    await Promise.all(clients.map((client) => client.onApplicationShutdown()));
    server.close();
  });

  const serviceFor = (host: RepositoryHost | null, path: string, token?: string) => {
    const client = new HostClient(apiEnv({ ...process.env, ENVIRONMENT_ADDRESSES: "any" }), lookup);
    clients.push(client);
    const repositories = {
      remoteAccess: async () => ({
        remoteUrl: host === null ? null : `${origin}/${path}.git`,
        token,
      }),
      hostOf: async () => host,
    } as unknown as RepositoryService;
    return new BranchProtectionService(repositories, client);
  };

  it("says GitHub's answer for a protected branch and for one that is not, with the token", async () => {
    asked.length = 0;
    const service = serviceFor("github", "team/shop", "ghp_secret");

    expect(await service.read("p", "main")).toEqual({ branch: "main", state: "protected" });
    expect(await service.read("p", "dev")).toEqual({ branch: "dev", state: "unprotected" });
    expect(asked.map((call) => call.token)).toEqual(["Bearer ghp_secret", "Bearer ghp_secret"]);
  });

  it("says GitLab's: protected for a 200, unprotected for a 404 of a branch of a visible project", async () => {
    const service = serviceFor("gitlab", "team/shop", "glpat-secret");

    expect(await service.read("p", "main")).toEqual({ branch: "main", state: "protected" });
    expect(await service.read("p", "dev")).toEqual({ branch: "dev", state: "unprotected" });
  });

  it("does not take a repository it cannot see for a branch left open", async () => {
    const gitlab = await serviceFor("gitlab", "team/missing").read("p", "main");
    const github = await serviceFor("github", "team/private").read("p", "main");
    const locked = await serviceFor("github", "team/locked").read("p", "main");

    expect(gitlab).toMatchObject({
      state: "unknown",
      reason: expect.stringContaining("not visible"),
    });
    expect(github).toMatchObject({
      state: "unknown",
      reason: expect.stringContaining("not visible"),
    });
    expect(locked).toMatchObject({ state: "unknown", reason: expect.stringContaining("token") });
  });

  it("asks nothing of a host it does not read, nor of a project without a remote", async () => {
    asked.length = 0;

    expect(await serviceFor("gitea", "team/shop").read("p", "main")).toEqual({
      branch: "main",
      state: "unsupported",
    });
    expect(await serviceFor("git", "team/shop").read("p", "main")).toEqual({
      branch: "main",
      state: "unsupported",
    });
    expect(await serviceFor(null, "team/shop").read("p", "main")).toEqual({
      branch: "main",
      state: "no_remote",
    });
    expect(asked).toEqual([]);
  });

  it("says why when the host cannot be reached", async () => {
    const dead = createServer();
    await new Promise<void>((resolve) => dead.listen(0, "127.0.0.1", resolve));
    const port = (dead.address() as AddressInfo).port;
    await new Promise((resolve) => dead.close(resolve));
    const client = new HostClient(apiEnv({ ...process.env, ENVIRONMENT_ADDRESSES: "any" }), lookup);
    clients.push(client);
    const service = new BranchProtectionService(
      {
        remoteAccess: async () => ({
          remoteUrl: `http://127.0.0.1:${port}/team/shop.git`,
          token: undefined,
        }),
        hostOf: async () => "github",
      } as unknown as RepositoryService,
      client,
    );

    expect(await service.read("p", "main")).toMatchObject({ state: "unknown" });
  });
});
