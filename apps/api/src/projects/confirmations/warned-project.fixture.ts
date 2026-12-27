import type { INestApplication } from "@nestjs/common";
import type { Db } from "@repo/db";
import type { HeldWarning, Job } from "@repo/schemas";
import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, vi } from "vitest";

import type { KeyAccount } from "#src/accounts/api-keys.service";
import { SessionReader } from "#src/accounts/signed-in.guard";
import { DB } from "#src/database";
import { ExecutorClient } from "#src/projects/repository/executor-client";
import { FakeExecutor } from "#src/projects/repository/executor.fixture";
import { startApp, TEST_ACCOUNT } from "#src/testing";

type MigrationWarning = Extract<HeldWarning, { kind: "migrations" }>["warnings"][number];

const AUTHOR = { name: "Ada", email: "ada@test.dev" };
const TABLE = "packages/db/migrations/20261227080000_orders/migration.sql";
export const KEY_NAME = "My assistant";
export const LOSS: MigrationWarning = {
  kind: "drop_column",
  path: TABLE,
  table: "orders",
  column: "sum",
};
export const SECRET_LINE = `export const key = "${["sk", "live", "a1B2c3D4e5F6g7H8"].join("_")}";\n`;

/**
 * The API over an executor of its own, with a project whose branch `work` waits to be merged into
 * `dev`: what the tests of the warnings and of the requests of an API key start from (ADR 0111).
 */
export function warnedProject() {
  const executor = new FakeExecutor();
  let app: INestApplication;
  let id: string;
  const api = () => request(app.getHttpServer());

  /** Every request after it is of this account, until the test ends or another one is said. */
  const as = (account: Partial<KeyAccount>) =>
    vi.spyOn(app.get(SessionReader), "read").mockResolvedValue({ ...TEST_ACCOUNT, ...account });
  /** The same with an API key. */
  const asKey = () => as({ viaKey: true, keyName: KEY_NAME });

  const head = (branch: string) => executor.workspaces.get(id)!.branches.get(branch)!;

  const change = (branch: string, files: Record<string, string>) =>
    executor.commit(id, {
      branch,
      parent: head(branch),
      message: "feat: a change",
      author: AUTHOR,
      changes: Object.entries(files).map(([path, content]) => ({ path, content })),
    });

  /** Runs the checks of a branch as the console asks them, and ends them as said. */
  async function checked(
    branch: string,
    ended: Partial<Job> = {},
    drafts = false,
    paths?: string[],
  ) {
    const { body } = await api()
      .post(`/projects/${id}/repository/checks`)
      .send({ branch, drafts, paths })
      .expect(202);
    const job = executor.jobsOf.get(id)!.find((one) => one.id === body.id)!;
    Object.assign(job, { status: "passed", commit: head(branch), ...ended });
    return job;
  }

  const merge = (source = "work", target = "dev", extra = {}) =>
    api()
      .post(`/projects/${id}/branch-merges?source=${source}&target=${target}`)
      .send({ expected: { source: head(source), target: head(target) }, ...extra });

  const compare = executor.compare.bind(executor);
  const warnOf = (...warnings: MigrationWarning[]) => {
    vi.spyOn(executor, "compare").mockImplementation(async (...asked) => ({
      ...(await compare(...asked)),
      migrations: [{ path: TABLE, statements: [], warnings }] as never,
    }));
  };

  const save = (path: string, content: string) =>
    api()
      .put(`/projects/${id}/repository/drafts`)
      .send({
        branch: "work",
        path,
        content,
        encoding: "utf-8",
        base: head("work"),
        baseSha: null,
      })
      .expect(200);

  const commit = (paths: string[], extra = {}) =>
    api()
      .post(`/projects/${id}/repository/commits`)
      .send({ branch: "work", message: "feat: a change", paths, ...extra });

  beforeAll(async () => {
    app = await startApp({
      env: { ENVIRONMENT_KEYS_SECRET: "ab".repeat(32) },
      override: (builder) => builder.overrideProvider(ExecutorClient).useValue(executor),
    });
  });
  beforeEach(async () => {
    const { body } = await api()
      .post("/projects")
      .send({
        name: "Warnings of a key",
        applications: [{ slug: "api", name: "API", type: "api" }],
      })
      .expect(201);
    id = body.id;
    await api()
      .put(`/projects/${id}/repository`)
      .send({ start: "empty", defaultBranch: "main" })
      .expect(201);
    await api()
      .post(`/projects/${id}/repository/branches`)
      .send({ name: "work", from: "dev" })
      .expect(201);
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    await api().delete(`/projects/${id}`);
  });
  afterAll(() => app.close());

  const deploy = async (body: object) => {
    const { body: listed } = await api().get("/projects").expect(200);
    const environments = listed.projects.find((one: { id: string }) => one.id === id)
      .environments as { id: string; slug: string }[];
    const dev = environments.find((one) => one.slug === "dev")!;
    return api().post(`/projects/${id}/environments/${dev.id}/dev/deploy`).send(body);
  };
  /** The latest deploy was held once it was answered, as the executor holds one. */
  const hold = (commit: string) => {
    const job = executor.jobsOf.get(id)!.find((one) => one.kind === "dev")!;
    Object.assign(job, { status: "failed", held: "migration", commit });
  };

  return {
    executor,
    db: () => app.get<Db>(DB),
    api,
    projectId: () => id,
    as,
    asKey,
    head,
    change,
    checked,
    merge,
    warnOf,
    save,
    commit,
    deploy,
    hold,
  };
}
