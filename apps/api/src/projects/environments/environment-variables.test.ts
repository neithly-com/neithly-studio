import { NotFoundException } from "@nestjs/common";
import type { Db } from "@repo/db";
import { AdminReader, type Deployed } from "@repo/environment-reader";
import { describe, expect, it, vi } from "vitest";

import type { AdminClient } from "#src/projects/environments/admin-client";
import { EnvironmentVariablesService } from "#src/projects/environments/environment-variables.service";
import type { ProjectsService } from "#src/projects/projects.service";
import { type ExecutorClient, ExecutorError } from "#src/projects/repository/executor-client";

const params = { projectId: "p", environmentId: "e" };

/** `.env.example` files by path, and the variables each app of the environment lacks by slug. */
function setup({
  environment = { branch: "release", deployedByTool: false } as {
    branch: string | null;
    deployedByTool: boolean;
  } | null,
  files = {} as Record<string, string>,
  lacking = {} as Record<string, string[]>,
  apps = ["api"],
  features = ["meta", "variables", "explicit"],
  status = 200,
} = {}) {
  const asked: { slug: string; names: string }[] = [];
  const db = {
    select: () => ({ from: () => ({ where: async () => (environment ? [environment] : []) }) }),
  } as unknown as Db;
  const deployed = apps.map(
    (slug) =>
      ({
        applicationId: `id-${slug}`,
        slug,
        type: "api",
        url: `http://${slug}.test`,
        target: async () => ({ url: `http://${slug}.test`, key: "key" }),
      }) as unknown as Deployed,
  );
  const projects = { deployed: async () => deployed } as unknown as ProjectsService;
  const reader = new AdminReader({
    transport: async (target, url) => {
      if (status !== 200) {
        return new Response("no", { status });
      }
      if (url.pathname.endsWith("/meta")) {
        return Response.json({
          api: "admin",
          version: 1,
          revision: 21,
          features,
          limits: { runs: 100, steps: 2000 },
          now: null,
        });
      }
      const slug = new URL(target.url).hostname.replace(".test", "");
      const names = url.searchParams.get("names") ?? "";
      asked.push({ slug, names });
      return Response.json({
        missing: names.split(",").filter((name) => lacking[slug]?.includes(name)),
      });
    },
  });
  const file = vi.fn(async (_project: string, branch: string, path: string) => {
    const content = files[`${branch}:${path}`];
    if (content === undefined) {
      throw new ExecutorError(404, "not_found", `No file ${path}`);
    }
    return { content };
  });
  const fileList = vi.fn(async (_project: string, branch: string) => ({
    branch,
    paths: Object.keys(files)
      .filter((key) => key.startsWith(`${branch}:`))
      .map((key) => key.slice(branch.length + 1)),
    truncated: false,
  }));
  const service = new EnvironmentVariablesService(
    db,
    projects,
    { reader } as unknown as AdminClient,
    { file, fileList } as unknown as ExecutorClient,
  );
  return { service, asked, file };
}

describe("the variables an environment lacks (ADR 0043)", () => {
  it("lists the secrets of the modules and API_KEY, which no value in the example declares", async () => {
    const { service } = setup({
      files: {
        "release:apps/api/.env.example":
          "API_KEY=\nBASIC_AUTH_SECRET=\nBASIC_AUTH_TOKEN_TTL=3600\n",
        "release:apps/api/src/orders/orders.controller.ts":
          "  @Post()\n  @ForKey()\n  create() {}\n",
        "release:neithly-studio.extensions.json": JSON.stringify({
          version: 1,
          extensions: {
            "basic-auth": {
              apps: ["api"],
              env: [
                { name: "BASIC_AUTH_SECRET", secret: true },
                { name: "BASIC_AUTH_TOKEN_TTL", secret: false },
              ],
            },
          },
        }),
      },
      lacking: { api: ["API_KEY", "BASIC_AUTH_SECRET", "BASIC_AUTH_TOKEN_TTL"] },
    });

    const read = await service.read(params);

    expect(read.applications[0]).toMatchObject({ missing: ["BASIC_AUTH_SECRET", "API_KEY"] });
  });

  it("reads the lock of a project made before the rename", async () => {
    const OLD_lock = "release:nocode.extensions.json";
    const { service } = setup({
      files: {
        "release:apps/api/.env.example": "BASIC_AUTH_SECRET=\n",
        [OLD_lock]: JSON.stringify({
          version: 1,
          extensions: {
            "basic-auth": { apps: ["api"], env: [{ name: "BASIC_AUTH_SECRET", secret: true }] },
          },
        }),
      },
      lacking: { api: ["BASIC_AUTH_SECRET"] },
    });

    const read = await service.read(params);

    expect(read.applications[0]).toMatchObject({ missing: ["BASIC_AUTH_SECRET"] });
  });

  it("expects API_KEY when a route file of a module asks the key", async () => {
    const route = { method: "GET", path: "/stats", file: "src/stats.route.ts" };
    const { service } = setup({
      files: {
        "release:apps/api/.env.example": "API_KEY=\n",
        "release:packages/demo/src/stats.route.ts": `  access: "key",\n`,
        "release:neithly-studio.extensions.json": JSON.stringify({
          version: 1,
          extensions: { demo: { apps: ["api"], env: [], routes: [route] } },
        }),
      },
      lacking: { api: ["API_KEY"] },
    });

    const read = await service.read(params);

    expect(read.applications[0]).toMatchObject({ missing: ["API_KEY"] });
  });

  it("does not expect API_KEY of an application whose routes are all public", async () => {
    const { service, asked } = setup({
      files: {
        "release:apps/api/.env.example": "API_KEY=\nPORT=3000\n",
        "release:apps/api/src/orders/orders.controller.ts": "  @Post()\n  create() {}\n",
      },
    });

    await service.read(params);

    expect(asked).toEqual([{ slug: "api", names: "PORT" }]);
  });

  it("lists, for each API, what its code expects and its environment has no value for", async () => {
    const { service, asked, file } = setup({
      files: {
        "release:apps/api/.env.example":
          "DATABASE_URL=postgres://x\nADMIN_API_KEY=\nSTRIPE_KEY=sk_test_secret\n",
        "release:apps/billing/.env.example": "APPS_SECRET=changeme\n",
      },
      apps: ["api", "billing"],
      lacking: { api: ["STRIPE_KEY"], billing: [] },
    });

    const read = await service.read(params);

    expect(read).toEqual({
      branch: "release",
      applications: [
        { applicationId: "id-api", state: "checked", declared: 2, missing: ["STRIPE_KEY"] },
        { applicationId: "id-billing", state: "checked", declared: 1, missing: [] },
      ],
    });
    // The code is read on the branch the environment runs, in the folder of each application.
    expect(file).toHaveBeenCalledWith("p", "release", "apps/api/.env.example");
    // Only names go out: the optional one is not asked, and no value of the example either.
    expect(asked).toContainEqual({ slug: "api", names: "DATABASE_URL,STRIPE_KEY" });
    expect(JSON.stringify(read)).not.toMatch(/sk_test_secret|postgres:\/\/x|changeme/);
  });

  it("expects nothing of an application whose code has no .env.example, and asks nothing", async () => {
    const { service, asked } = setup();

    expect((await service.read(params)).applications).toEqual([
      { applicationId: "id-api", state: "checked", declared: 0, missing: [] },
    ]);
    expect(asked).toEqual([]);
  });

  it("reads the branch `dev` for Dev, which has none until it is given one", async () => {
    const { service, file } = setup({ environment: { branch: null, deployedByTool: true } });

    expect((await service.read(params)).branch).toBe("dev");
    expect(file).toHaveBeenCalledWith("p", "dev", "apps/api/.env.example");
  });

  it("says no branch where an environment runs none, instead of nothing missing", async () => {
    const { service, file } = setup({ environment: { branch: null, deployedByTool: false } });

    expect(await service.read(params)).toEqual({
      branch: null,
      applications: [{ applicationId: "id-api", state: "no_branch", declared: 0, missing: [] }],
    });
    expect(file).not.toHaveBeenCalled();
  });

  it("tells an API of an older revision apart from one with nothing missing", async () => {
    const { service } = setup({
      files: { "release:apps/api/.env.example": "DATABASE_URL=x\n" },
      features: ["meta", "explicit"],
    });

    expect((await service.read(params)).applications).toEqual([
      {
        applicationId: "id-api",
        state: "outdated",
        declared: 1,
        missing: [],
        message: expect.stringContaining("without variables"),
      },
    ]);
  });

  it("tells an environment that does not answer apart from one with nothing missing", async () => {
    const { service } = setup({
      files: { "release:apps/api/.env.example": "DATABASE_URL=x\n" },
      status: 401,
    });

    expect((await service.read(params)).applications[0]).toMatchObject({
      state: "refused",
      declared: 1,
      missing: [],
    });
  });

  it("fails when the repository itself cannot be read, as nothing says it is complete", async () => {
    const { service, file } = setup();
    file.mockRejectedValueOnce(new ExecutorError(503, "dev_unavailable", "The executor is down"));

    await expect(service.read(params)).rejects.toBeInstanceOf(ExecutorError);
  });

  it("is a 404 for an environment of no such project", async () => {
    const { service } = setup({ environment: null });

    await expect(service.read(params)).rejects.toBeInstanceOf(NotFoundException);
  });
});
