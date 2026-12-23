import { randomUUID } from "node:crypto";

import { Body, Controller, Inject, type INestApplication, Module, Post } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { Db } from "@repo/db";
import { WorkflowError } from "@repo/workflow";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";

import { AppModule } from "#src/app.module";
import { createOpenApiDocument } from "#src/app.setup";
import { DB } from "#src/database";
import { apiClient, startApp } from "#src/testing";
import { Workflow, type WorkflowRun } from "#src/workflows/workflow.decorator";
import { Workflows, WorkflowsModule } from "#src/workflows/workflows.module";

const input = z.object({ order: z.string() });

/** A key no earlier run of the tests used: the keys outlive the tests, in the database. */
const fresh = (name: string) => `${name}-${randomUUID()}`;
const [doubleClick, otherInput, refusal, shared] = ["dbl", "k", "ref", "shared"].map(fresh) as [
  string,
  string,
  string,
  string,
];

/** How many times each order was invoiced: a repeated request must not add one. */
const invoiced = new Map<string, number>();

@Workflow({
  slug: "idempotency-probe-invoice",
  trigger: { type: "http" },
  route: { method: "POST", path: "/idempotency-probe/invoices" },
  input,
})
class InvoiceWorkflow implements WorkflowRun<z.output<typeof input>, { invoiced: string }> {
  async run({ order }: z.output<typeof input>) {
    invoiced.set(order, (invoiced.get(order) ?? 0) + 1);
    if (order === "refused") {
      throw new WorkflowError(409, "Already invoiced");
    }
    return { invoiced: order };
  }
}

@Controller("idempotency-probe")
class InvoiceController {
  constructor(@Inject(Workflows) private readonly workflows: Workflows) {}

  @Post("invoices")
  invoice(@Body({ schema: input }) body: z.output<typeof input>) {
    return this.workflows.run(InvoiceWorkflow, body);
  }
}

@Module({
  imports: [WorkflowsModule.forFeature({ events: [] })],
  controllers: [InvoiceController],
  providers: [InvoiceWorkflow],
})
class ProbeModule {}

describe("the Idempotency-Key header of a route that runs a workflow", () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await startApp({ imports: [ProbeModule] });
  });

  afterAll(async () => {
    await app.close();
  });

  it("runs the workflow once for a key, and answers a repeat with the first answer, marked", async () => {
    const client = await apiClient(app);
    const send = () =>
      client
        .post("/idempotency-probe/invoices")
        .set("Idempotency-Key", doubleClick)
        .send({ order: "a" });

    const first = await send().expect(201);
    const again = await send().expect(201);

    expect(again.body).toEqual(first.body);
    expect(first.headers["idempotent-replayed"]).toBeUndefined();
    expect(again.headers["idempotent-replayed"]).toBe("true");
    expect(invoiced.get("a")).toBe(1);
  });

  it("runs the workflow each time without a key, as before", async () => {
    const client = await apiClient(app);
    await client.post("/idempotency-probe/invoices").send({ order: "b" }).expect(201);
    await client.post("/idempotency-probe/invoices").send({ order: "b" }).expect(201);
    expect(invoiced.get("b")).toBe(2);
  });

  it("refuses the key of another request with a 422, a key that is not valid with a 400", async () => {
    const client = await apiClient(app);
    const post = (key: string, order: string) =>
      client.post("/idempotency-probe/invoices").set("Idempotency-Key", key).send({ order });

    await post(otherInput, "c").expect(201);
    await post(otherInput, "d").expect(422);
    await post("with space", "c").expect(400);
    expect(invoiced.get("d")).toBeUndefined();
  });

  it("answers a refusal of the workflow again without running it again, nor counting it again", async () => {
    const db = app.get<Db>(DB);
    const refused = async () => {
      const { rows } = await db.execute<{ refused: number }>(sql`
        select coalesce(sum(refused), 0)::int as refused from wf.sync_counts
        where slug = 'idempotency-probe-invoice'`);
      return rows[0]?.refused;
    };
    // The refusals of the tests before are counted after their answer, on their own: one landing
    // after the delete below would be counted here. Wait until none comes any more.
    for (let quiet = 0, last = await refused(); quiet < 8;) {
      await new Promise((resolve) => setTimeout(resolve, 50));
      const now = await refused();
      quiet = now === last ? quiet + 1 : 0;
      last = now;
    }
    await db.execute(sql`delete from wf.sync_counts where slug = 'idempotency-probe-invoice'`);
    const client = await apiClient(app);
    const send = () =>
      client
        .post("/idempotency-probe/invoices")
        .set("Idempotency-Key", refusal)
        .send({ order: "refused" });

    expect((await send().expect(409)).body).toMatchObject({ message: "Already invoiced" });
    const again = await send().expect(409);
    expect(again.headers["idempotent-replayed"]).toBe("true");
    expect(invoiced.get("refused")).toBe(1);

    // A refusal of its own after the replay, waited for: the replay would be counted before it.
    await client.post("/idempotency-probe/invoices").send({}).expect(400);
    await expect.poll(refused).toBe(2);
  });

  it("does not give the answer of a sender to another sender with the same key", async () => {
    const client = await apiClient(app);
    const post = (token: string) =>
      client
        .post("/idempotency-probe/invoices")
        .set("Idempotency-Key", shared)
        .set("Authorization", `Bearer ${token}`)
        .send({ order: "e" });

    await post("ada").expect(201);
    const other = await post("grace").expect(201);

    expect(other.headers["idempotent-replayed"]).toBeUndefined();
    expect(invoiced.get("e")).toBe(2);
  });

  it("declares the header, optional, on the route of a workflow and not on the other routes", () => {
    const { paths } = createOpenApiDocument(app);

    const parameters = paths["/idempotency-probe/invoices"]?.post?.parameters ?? [];
    expect(parameters).toContainEqual(
      expect.objectContaining({ name: "Idempotency-Key", in: "header", required: false }),
    );
    const others = Object.entries(paths)
      // The routes the tool serves itself: they run no workflow of the project.
      .filter(([path]) => path === "/health" || path.startsWith("/admin/"))
      .flatMap(([, operations]) => Object.values(operations ?? {}))
      .flatMap((operation) => (operation as { parameters?: { name: string }[] }).parameters ?? []);
    expect(others.some((parameter) => parameter.name === "Idempotency-Key")).toBe(false);
  });

  it("declares it in the document made in preview, as `pnpm dev` does, where nothing is instantiated", async () => {
    @Module({ imports: [AppModule, ProbeModule] })
    class PreviewModule {}
    const preview = await NestFactory.create(PreviewModule, { preview: true, logger: false });
    try {
      expect(
        createOpenApiDocument(preview).paths["/idempotency-probe/invoices"]?.post?.parameters,
      ).toContainEqual(
        expect.objectContaining({ name: "Idempotency-Key", in: "header", required: false }),
      );
    } finally {
      await preview.close();
    }
  });
});
