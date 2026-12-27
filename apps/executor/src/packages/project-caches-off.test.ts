import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { INestApplication } from "@nestjs/common";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterAll, beforeAll, expect, it } from "vitest";

import { AppModule } from "#src/app.module";
import { configureApp } from "#src/app.setup";
import { appEnv, ENV } from "#src/env";
import { repositoryPnpm } from "#src/test-pnpm";

const SECRET = "ef".repeat(32);

let app: INestApplication;
let root: string;

const call = (method: "get" | "post" | "put", path: string) =>
  request(app.getHttpServer())[method](path).set("Authorization", `Bearer ${SECRET}`);

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "executor-caches-off-"));
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(ENV)
    .useValue(
      appEnv({
        LOG_LEVEL: "silent",
        ISOLATE: "off",
        SHARED_PACKAGES: "off",
        EXECUTOR_SECRET: SECRET,
        WORKSPACES_DIR: root,
        PNPM: repositoryPnpm(),
      }),
    )
    .compile();
  app = configureApp(moduleRef.createNestApplication<NestExpressApplication>({ bufferLogs: true }));
  await app.init();
});

afterAll(async () => {
  await app?.close();
  await rm(root, { recursive: true, force: true });
});

it("keeps what pnpm read of the registry after a job with SHARED_PACKAGES off, for a project linked from the shared store before", async () => {
  const id = randomUUID();
  await call("put", `/v1/projects/${id}/workspace`).send({ defaultBranch: "main" }).expect(201);
  await call("post", `/v1/projects/${id}/commits`)
    .send({
      branch: "main",
      parent: null,
      message: "chore: start",
      author: { name: "Ada", email: "ada@example.com" },
      changes: [{ path: "package.json", content: '{ "name": "essai", "private": true }\n' }],
    })
    .expect(201);
  await mkdir(join(root, id, ".store-view"), { recursive: true });
  await mkdir(join(root, id, ".cache", "pnpm", "v12", "metadata"), { recursive: true });

  const { body: started } = await call("post", `/v1/projects/${id}/jobs`)
    .send({ kind: "checks", branch: "main" })
    .expect(202);
  // The job reads as ended once what it leaves was removed.
  await expect
    .poll(
      async () => (await call("get", `/v1/projects/${id}/jobs/${started.id}`)).body.endedAt ?? null,
      { timeout: 60_000 },
    )
    .not.toBeNull();

  expect(await readdir(join(root, id, ".cache", "pnpm", "v12"))).toContain("metadata");
}, 90_000);
