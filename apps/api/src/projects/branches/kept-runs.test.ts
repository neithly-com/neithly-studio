import { randomUUID } from "node:crypto";

import type { INestApplication } from "@nestjs/common";
import { type Db, projectsTable } from "@repo/db";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { DB } from "#src/database";
import { ExecutorClient } from "#src/projects/repository/executor-client";
import { FakeExecutor } from "#src/projects/repository/executor.fixture";
import { startApp } from "#src/testing";

describe("a commit that edits a workflow of an extension", () => {
  const executor = new FakeExecutor();
  let app: INestApplication;
  const api = () => request(app.getHttpServer());

  /** A project whose `main` is written on directly, and the head of it. */
  async function started() {
    const { body } = await api()
      .post("/projects")
      .send({ name: `Kept runs ${randomUUID()}`, applications: [] })
      .expect(201);
    const id: string = body.id;
    await api().put(`/projects/${id}/repository`).send({ start: "empty" }).expect(201);
    // Production protects `main` from the start (ADR 0020).
    const { body: listed } = await api().get("/projects").expect(200);
    const project = (
      listed.projects as { id: string; environments: { id: string; slug: string }[] }[]
    ).find((each) => each.id === id)!;
    const { id: production } = project.environments.find(({ slug }) => slug === "production")!;
    await api()
      .put(`/projects/${id}/environments/${production}`)
      .send({ deployments: [], name: "Production", protected: false })
      .expect(200);
    return { id, head: executor.workspaces.get(id)!.branches.get("main")! };
  }

  async function read(id: string, path: string) {
    const { body } = await api()
      .get(`/projects/${id}/repository/file`)
      .query({ branch: "main", path })
      .expect(200);
    return body as { content: string; sha: string };
  }

  const save = (id: string, draft: object) =>
    api()
      .put(`/projects/${id}/repository/drafts`)
      .send({ branch: "main", ...draft });

  beforeAll(async () => {
    app = await startApp({
      env: { ENVIRONMENT_KEYS_SECRET: "ab".repeat(32) },
      override: (builder) => builder.overrideProvider(ExecutorClient).useValue(executor),
    });
  });

  afterAll(async () => {
    // The e2e, which run without an executor, delete what is there.
    await app.get<Db>(DB).delete(projectsTable);
    await app.close();
  });

  it("keeps the code of the runs under way", async () => {
    const { id, head } = await started();
    const lock = "neithly-studio.extensions.json";
    const code = "packages/alice--hello/src/greet.workflow.ts";
    const own = "packages/alice--hello/src/ours.ts";
    const greet = (step: string) =>
      `import { workflow } from "@repo/extension-sdk";\n\nimport { say } from "./ours";\n\nexport default workflow("Greet", { every: "hour" }, async ({ step }) => {\n  await step("${step}", () => say());\n});\n`;
    const locked = {
      id: "alice/hello",
      version: "1.0.0",
      settings: {},
      plan: "default",
      apps: ["api"],
      source: { repository: "alice/extensions", folder: "hello", commit: "c".repeat(40) },
      files: ["src/greet.workflow.ts"],
      tables: [],
      env: [],
      routes: [],
      providers: [],
      nodes: [],
      workflows: [{ file: "src/greet.workflow.ts", label: "Greet", scheduled: true }],
      overrides: {},
    };
    const commit = (paths: string[]) =>
      api()
        .post(`/projects/${id}/repository/commits`)
        .send({ branch: "main", message: "feat: greet", paths });
    const files = [
      [lock, JSON.stringify({ version: 6, extensions: { "alice--hello": locked } })],
      [code, greet("Say hello")],
      // Added by the person: no list of the extension has it.
      [own, "export const say = () => 1;\n"],
    ] as const;
    for (const [path, content] of files) {
      await save(id, { path, content, base: head, baseSha: null }).expect(200);
    }
    const first = await commit(files.map(([path]) => path)).expect(201);
    expect(first.body.committed).toEqual([lock, own, code].toSorted());

    const now = await read(id, code);
    await save(id, {
      path: code,
      content: greet("Say goodbye"),
      base: first.body.commit,
      baseSha: now.sha,
    }).expect(200);
    const second = await commit([code]).expect(201);
    const kept = "packages/alice--hello/kept/greet.v1/src";
    expect(second.body.committed).toEqual(
      [
        lock,
        "apps/api/src/extensions.ts",
        code,
        `${kept}/greet.workflow.ts`,
        `${kept}/ours.ts`,
      ].toSorted(),
    );
    expect((await read(id, `${kept}/greet.workflow.ts`)).content).toBe(greet("Say hello"));
    expect(
      JSON.parse((await read(id, lock)).content!).extensions["alice--hello"].workflows,
    ).toMatchObject([{ version: 2 }]);
  });
});
