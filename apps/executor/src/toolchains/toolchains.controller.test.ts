import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { INestApplication } from "@nestjs/common";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { AppModule } from "#src/app.module";
import { configureApp } from "#src/app.setup";
import { appEnv, ENV } from "#src/env";

const SECRET = "ab".repeat(32);

let root: string;
let app: INestApplication;

/** An extension as the API installs one, naming one tool. */
async function install(id: string, tool: string) {
  const folder = join(root, "extensions", id);
  await mkdir(folder, { recursive: true });
  await writeFile(
    join(folder, "extension.json"),
    JSON.stringify({
      id,
      name: id,
      version: "1.0.0",
      type: "app-kind",
      appKind: {
        family: "api",
        language: "python",
        capabilities: ["admin"],
        run: { built: ".venv/pyvenv.cfg", start: ["python", "-m", "app"] },
        toolchain: [
          {
            name: tool,
            version: "1",
            downloads: {
              "linux-x64": {
                url: "https://example.com/tool.tar.gz",
                sha256: "0".repeat(64),
                bin: "bin",
              },
            },
          },
        ],
      },
    }),
  );
  await writeFile(
    join(folder, ".source.json"),
    JSON.stringify({
      repository: "someone/extensions",
      folder: id,
      ref: "v1",
      commit: "a".repeat(40),
      installedAt: "2026-12-20T00:00:00.000Z",
    }),
  );
}

/** A tool as an install leaves it. */
async function leave(tool: string) {
  const folder = join(root, "toolchains", tool, "1-linux-x64");
  await mkdir(folder, { recursive: true });
  await writeFile(join(folder, ".installed"), `${tool}\n`);
}

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "executor-tools-"));
  await install("snake", "uv");
  await leave("uv");
  await leave("python");
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(ENV)
    .useValue(
      appEnv({
        LOG_LEVEL: "silent",
        ISOLATE: "off",
        EXECUTOR_SECRET: SECRET,
        WORKSPACES_DIR: join(root, "workspaces"),
        EXTENSIONS_DIR: join(root, "extensions"),
        TOOLCHAINS_DIR: join(root, "toolchains"),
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

describe("the tools of the extensions gone (ADR 0036)", () => {
  it("are removed as the executor starts: what no extension installed names is gone", async () => {
    // onModuleInit prunes in the background.
    await expect
      .poll(() => existsSync(join(root, "toolchains", "python")), { timeout: 5_000 })
      .toBe(false);
    expect(existsSync(join(root, "toolchains", "uv", "1-linux-x64"))).toBe(true);
  });

  it("are removed when the API asks, after it removes an extension", async () => {
    await leave("pyright");
    const { body } = await request(app.getHttpServer())
      .post("/v1/toolchains/prune")
      .set("Authorization", `Bearer ${SECRET}`)
      .expect(200);
    expect(body).toEqual({ removed: ["pyright"] });

    await rm(join(root, "extensions", "snake"), { recursive: true });
    const again = await request(app.getHttpServer())
      .post("/v1/toolchains/prune")
      .set("Authorization", `Bearer ${SECRET}`)
      .expect(200);
    expect(again.body).toEqual({ removed: ["uv"] });
    expect(existsSync(join(root, "toolchains", "uv"))).toBe(false);
  });

  it("need the secret", async () => {
    await request(app.getHttpServer()).post("/v1/toolchains/prune").expect(401);
    await request(app.getHttpServer())
      .post("/v1/toolchains/prune")
      .set("Authorization", `Bearer ${"cd".repeat(32)}`)
      .expect(401);
  });
});
