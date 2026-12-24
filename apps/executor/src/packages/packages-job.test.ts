import { createHash, randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

import type { INestApplication } from "@nestjs/common";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { AppModule } from "#src/app.module";
import { configureApp } from "#src/app.setup";
import { appEnv, ENV } from "#src/env";
import type { Job } from "#src/jobs";

const SECRET = "ef".repeat(32);
const author = { name: "Ada", email: "ada@example.com" };

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

/** The package.json of a package, packed as a registry serves it. */
function packed(manifest: object) {
  const content = Buffer.from(json(manifest));
  const header = Buffer.alloc(512);
  header.write("package/package.json", 0);
  header.write("0000644\0", 100);
  header.write("0000000\0", 108);
  header.write("0000000\0", 116);
  header.write(`${content.length.toString(8).padStart(11, "0")}\0`, 124);
  header.write("00000000000\0", 136);
  // The checksum is that of the header with spaces in its own place.
  header.write("        ", 148);
  header.write("0", 156);
  header.write("ustar\u000000", 257);
  const sum = header.reduce((total, byte) => total + byte, 0);
  header.write(`${sum.toString(8).padStart(6, "0")}\0 `, 148);
  const padding = Buffer.alloc((512 - (content.length % 512)) % 512);
  return gzipSync(Buffer.concat([header, content, padding, Buffer.alloc(1024)]));
}

/** The libraries of the registry of the tests: the one a project starts with, and one to add. */
const LIBRARIES = Object.fromEntries(
  [
    { name: "socle", version: "1.0.0" },
    { name: "marque", version: "1.2.0" },
    // A package that runs a script when installed (what the registry calls hasInstallScript).
    { name: "gripe", version: "2.0.0", scripts: { postinstall: "node -e 0" } },
  ].map((manifest) => {
    const tarball = packed(manifest);
    const integrity = `sha512-${createHash("sha512").update(tarball).digest("base64")}`;
    return [manifest.name, { ...manifest, tarball, integrity }];
  }),
);

/** A registry on this machine: the tests reach no other. */
function registry() {
  const server = createServer((req, res) => {
    const [, name = "", file] = (req.url ?? "").split("/");
    const library = LIBRARIES[name];
    if (library === undefined) {
      res.statusCode = 404;
      res.setHeader("Content-Type", "application/json");
      res.end('{"error":"Not found"}');
      return;
    }
    if (file !== undefined) {
      res.end(library.tarball);
      return;
    }
    const { version, integrity } = library;
    const tarball = `http://${req.headers.host}/${name}/-/${name}-${version}.tgz`;
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        name,
        "dist-tags": { latest: version },
        // Old enough for pnpm, which refuses what was published today.
        time: { created: "2020-01-01T00:00:00.000Z", [version]: "2020-01-01T00:00:00.000Z" },
        versions: {
          [version]: {
            name,
            version,
            dist: { tarball, integrity },
            ...(library.scripts ? { scripts: library.scripts, hasInstallScript: true } : {}),
          },
        },
      }),
    );
  });
  return new Promise<Server>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve(server));
  });
}

/** A monorepo as the tool makes one, with an application to add packages to. */
const MONOREPO = {
  "package.json": json({ name: "essai", private: true, scripts: { check: "node --version" } }),
  // As the tool's own projects have it: a `permissions` block, where pnpm puts the decisions.
  "pnpm-workspace.yaml":
    "packages:\n  - apps/*\n  - packages/*\n\npermissions:\n  esbuild:\n    build: false\n",
  "apps/livraison/package.json": json({ name: "livraison", private: true, version: "1.0.0" }),
};

describe("the packages of a project (ADR 0089)", { timeout: 90_000 }, () => {
  let app: INestApplication;
  let root: string;
  let packages: Server;

  const call = (method: "get" | "post" | "put", path: string) =>
    request(app.getHttpServer())[method](path).set("Authorization", `Bearer ${SECRET}`);

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), "executor-packages-"));
    packages = await registry();
    const { port } = packages.address() as AddressInfo;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ENV)
      .useValue(
        appEnv({
          LOG_LEVEL: "silent",
          ISOLATE: "off",
          EXECUTOR_SECRET: SECRET,
          WORKSPACES_DIR: root,
          PNPM: process.env.npm_execpath ?? "pnpm",
          NPM_REGISTRY: `http://127.0.0.1:${port}`,
        }),
      )
      .compile();
    app = configureApp(
      moduleRef.createNestApplication<NestExpressApplication>({ bufferLogs: true }),
    );
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
    await new Promise((resolve) => packages.close(resolve));
    await rm(root, { recursive: true, force: true });
  });

  async function project() {
    const id = randomUUID();
    await call("put", `/v1/projects/${id}/workspace`).send({ defaultBranch: "main" }).expect(201);
    await call("post", `/v1/projects/${id}/commits`)
      .send({
        branch: "main",
        parent: null,
        message: "chore: start",
        author,
        changes: Object.entries(MONOREPO).map(([path, content]) => ({ path, content })),
      })
      .expect(201);
    return id;
  }

  /** The job asked, once it ended. */
  async function change(id: string, body: Record<string, unknown>) {
    const { body: started } = await call("post", `/v1/projects/${id}/jobs`)
      .send({
        kind: "packages",
        branch: "main",
        message: "feat: change a package",
        author,
        target: "apps/livraison",
        ...body,
      })
      .expect(202);
    for (let attempt = 0; attempt < 800; attempt += 1) {
      const { body: job } = await call("get", `/v1/projects/${id}/jobs/${started.id}`).expect(200);
      if (job.status === "passed" || job.status === "failed") {
        return job as Job;
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error("The job did not end");
  }

  async function read(id: string, path: string) {
    const { body } = await call("get", `/v1/projects/${id}/file`)
      .query({ branch: "main", path })
      .expect(200);
    return body.content as string;
  }

  async function headOf(id: string) {
    const { body } = await call("get", `/v1/projects/${id}/workspace`).expect(200);
    return body.branches[0].head as string;
  }

  it("adds a package to an application in one commit: manifest and lockfile", async () => {
    const id = await project();
    const before = await headOf(id);

    const job = await change(id, { action: "add", name: "marque" });

    expect(job.status).toBe("passed");
    expect(await headOf(id)).not.toBe(before);
    expect(JSON.parse(await read(id, "apps/livraison/package.json")).dependencies).toEqual({
      marque: "^1.2.0",
    });
    expect(await read(id, "pnpm-lock.yaml")).toContain("marque@1.2.0:");
  });

  it("blocks the install script of a package, and an admin's choice allows it", async () => {
    const blocked = await project();
    expect((await change(blocked, { action: "add", name: "gripe" })).status).toBe("passed");
    expect(await read(blocked, "pnpm-workspace.yaml")).toMatch(
      /permissions:[\s\S]*\n  gripe:\n    build: false/,
    );

    const allowed = await project();
    expect(
      (await change(allowed, { action: "add", name: "gripe", allowScripts: ["gripe"] })).status,
    ).toBe("passed");
    expect(await read(allowed, "pnpm-workspace.yaml")).toMatch(/\n  gripe:\n    build: true/);
  });

  it("adds a development package to the root, and removes a package", async () => {
    const id = await project();
    await change(id, { action: "add", name: "socle", target: ".", dev: true });
    expect(JSON.parse(await read(id, "package.json")).devDependencies).toEqual({ socle: "^1.0.0" });

    await change(id, { action: "add", name: "marque" });
    const removed = await change(id, { action: "remove", name: "marque" });
    expect(removed.status).toBe("passed");
    expect(JSON.parse(await read(id, "apps/livraison/package.json")).dependencies ?? {}).toEqual(
      {},
    );
    expect(await read(id, "pnpm-lock.yaml")).not.toContain("marque@");
  });

  it("commits nothing when the package is already as asked", async () => {
    const id = await project();
    await change(id, { action: "add", name: "marque", version: "1.2.0" });
    const head = await headOf(id);

    const again = await change(id, { action: "add", name: "marque", version: "1.2.0" });

    expect(again.status).toBe("passed");
    expect(await headOf(id)).toBe(head);
  });

  it("says why a package that does not exist is not added, and leaves the branch alone", async () => {
    const id = await project();
    const head = await headOf(id);

    const job = await change(id, { action: "add", name: "introuvable" });

    expect(job.status).toBe("failed");
    expect(job.steps.find((step) => step.name === "packages")?.output).toContain("introuvable");
    expect(job.steps.find((step) => step.name === "commit")?.status).toBe("skipped");
    expect(await headOf(id)).toBe(head);
  });

  it.each([
    ["a Git address", { name: "git+https://example.com/x.git" }],
    ["a local path", { name: "file:../x" }],
    ["a range", { name: "marque", version: "^1" }],
    ["an option", { name: "--registry=https://evil.example" }],
    ["a folder out of the monorepo", { name: "marque", target: "../x" }],
    ["a folder that is not an application", { name: "marque", target: "tooling/x" }],
  ])("refuses %s before any command runs", async (_, body) => {
    const id = await project();
    const head = await headOf(id);
    await call("post", `/v1/projects/${id}/jobs`)
      .send({
        kind: "packages",
        branch: "main",
        message: "feat: x",
        author,
        action: "add",
        target: "apps/livraison",
        ...body,
      })
      .expect(400);
    expect(await headOf(id)).toBe(head);
  });

  it("refuses a branch that is not there", async () => {
    const id = await project();
    await call("post", `/v1/projects/${id}/jobs`)
      .send({
        kind: "packages",
        branch: "absente",
        message: "feat: x",
        author,
        action: "add",
        name: "marque",
        target: "apps/livraison",
      })
      .expect(404);
  });
});
