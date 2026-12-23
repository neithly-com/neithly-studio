// What a route or a workflow run in a request answers when Postgres refuses what it writes (test
// of 2026-12-13, J21): a refusal of the caller's values, said in English, never a mute 500.
import { inspect } from "node:util";

import { Controller, Get, Inject, type INestApplication, Logger, Query } from "@nestjs/common";
import { createDb, type Db } from "@repo/db";
import { defineWorkflow, type Engine } from "@repo/workflow";
import { createAdmin } from "@repo/workflow/admin";
import { eq, sql } from "drizzle-orm";
import { integer, snakeCase, text, uuid } from "drizzle-orm/pg-core";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, onTestFinished, vi } from "vitest";
import { z } from "zod";

import { DB } from "#src/database";
import { nowhere, startApp } from "#src/testing";
import { ENGINE } from "#src/workflows/workflows.module";

// Tables of these tests only, made and dropped here.
const sites = snakeCase.table("refusal_probe_sites", {
  id: uuid().primaryKey(),
  name: text().notNull().unique(),
  size: integer(),
});
const visits = snakeCase.table("refusal_probe_visits", {
  id: uuid()
    .primaryKey()
    .default(sql`uuidv7()`),
  siteId: uuid().notNull(),
});

const SITE = "01900000-0000-7000-8000-0000000000a1";
const NOWHERE = "01900000-0000-7000-8000-0000000000ff";

/** A visit added by a step of a workflow run in the request, as the generator writes one. */
const addVisit = defineWorkflow({
  slug: "add-visit",
  trigger: { type: "http" },
  input: z.object({ siteId: z.string() }),
  run: (ctx, input) =>
    ctx.step("insert", async () => {
      const db = probeDb!;
      await db.insert(visits).values({ siteId: input.siteId });
      return "added";
    }),
});

let probeDb: Db | undefined;

@Controller("refusal-probe")
class RefusalProbeController {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(ENGINE) private readonly engine: Engine,
  ) {}

  @Get("site")
  async probeSite(
    @Query("name") name: string | undefined,
    @Query("size") size: string | undefined,
    @Query("id") id = SITE,
  ) {
    await this.db
      .insert(sites)
      .values({ id, name: name as string, size: size === undefined ? null : Number(size) });
    return "added";
  }

  @Get("visit")
  async probeVisit(@Query("site") site: string) {
    await this.db.insert(visits).values({ siteId: site });
    return "added";
  }

  @Get("visit-in-workflow")
  probeVisitInWorkflow(@Query("site") site: string) {
    return this.engine.runSync(addVisit, { siteId: site });
  }

  @Get("delete-site")
  async probeDeleteSite() {
    await this.db.delete(sites).where(eq(sites.id, SITE));
    return "deleted";
  }

  @Get("restrict")
  async probeRestrict() {
    await this.db.execute(sql`delete from refusal_probe_owners`);
    return "deleted";
  }

  @Get("cast")
  async probeCast(@Query("value") value: string, @Query("type") type: string) {
    await this.db.execute(sql`select cast(${value}::text as ${sql.raw(type)})`);
    return "read";
  }

  @Get("code")
  async probeCode() {
    await this.db.execute(sql`insert into refusal_probe_codes values ('long')`);
    return "added";
  }

  @Get("text")
  async probeText() {
    await this.db.insert(sites).values({ id: NOWHERE, name: "a\u0000b" });
    return "added";
  }

  @Get("deadlock")
  async probeDeadlock() {
    await this.db.execute(sql`do $$ begin raise sqlstate '40P01'; end $$`);
    return "read";
  }

  @Get("transaction")
  async probeTransaction() {
    await this.db.transaction(async (tx) => {
      await tx.execute(sql`select 1`);
    });
    return "read";
  }

  @Get("mail")
  async probeMail(
    @Query("email") email: string,
    @Query("code") code: string,
    @Query("order") order?: string,
  ) {
    await this.db.execute(
      sql`insert into refusal_probe_mails values (${email}, ${code}, ${order ?? null})`,
    );
    return "added";
  }

  @Get("missing")
  async probeMissing() {
    await this.db.execute(sql`select * from refusal_probe_nowhere`);
    return "read";
  }
}

describe("a statement Postgres refuses in a request (test of 2026-12-13, J21)", () => {
  let app: INestApplication;
  const get = (path: string) => request(app.getHttpServer()).get(`/refusal-probe/${path}`);

  beforeAll(async () => {
    app = await startApp({ controllers: [RefusalProbeController] });
    const db = app.get<Db>(DB);
    probeDb = db;
    await db.execute(
      sql`drop table if exists refusal_probe_keys, refusal_probe_owners, refusal_probe_visits, refusal_probe_sites`,
    );
    await db.execute(sql`
      create table refusal_probe_sites (
        id uuid primary key,
        name text not null unique,
        size integer check (size >= 0)
      )
    `);
    await db.execute(sql`
      create table refusal_probe_visits (
        id uuid primary key default uuidv7(),
        site_id uuid not null references refusal_probe_sites (id)
      )
    `);
    await db.execute(sql`drop type if exists refusal_probe_state`);
    await db.execute(sql`create type refusal_probe_state as enum ('open', 'done')`);
    await db.execute(sql`drop table if exists refusal_probe_codes`);
    await db.execute(sql`create table refusal_probe_codes (code varchar(2))`);
    await db.execute(sql`drop table if exists refusal_probe_mails`);
    await db.execute(
      sql`create table refusal_probe_mails (email text, code varchar(10), "order" text)`,
    );
    await db.execute(sql`create unique index on refusal_probe_mails (lower(email))`);
    await db.execute(sql`create unique index on refusal_probe_mails (lower(code))`);
    await db.execute(sql`create unique index on refusal_probe_mails (lower("order"))`);
    await db.execute(sql`create table refusal_probe_owners (id uuid primary key)`);
    await db.execute(sql`
      create table refusal_probe_keys (
        owner_id uuid not null references refusal_probe_owners (id) on delete restrict
      )
    `);
    await db.execute(sql`insert into refusal_probe_owners values (${SITE})`);
    await db.execute(sql`insert into refusal_probe_keys values (${SITE})`);
  });

  afterAll(async () => {
    await probeDb?.execute(
      sql`drop table if exists refusal_probe_keys, refusal_probe_owners, refusal_probe_visits, refusal_probe_sites`,
    );
    await app?.close();
  });

  it("answers 422 for a value that points to no row, in a route or a step of a workflow", async () => {
    const { body } = await get(`visit?site=${NOWHERE}`).expect(422);
    expect(body).toEqual({
      statusCode: 422,
      message: "The linked record does not exist.",
      fields: ["site_id"],
    });

    const inWorkflow = await get(`visit-in-workflow?site=${NOWHERE}`).expect(422);
    expect(inWorkflow.body).toEqual(body);
  });

  it("keeps the refusal of a workflow with the status it answered, as a refusal", async () => {
    await get(`visit-in-workflow?site=${NOWHERE}`).expect(422);

    const { problems } = await createAdmin(probeDb!, { app: { id: "api" } }).callProblems(
      addVisit.slug,
    );
    expect(problems[0]).toMatchObject({
      status: 422,
      message: expect.stringContaining("violates foreign key constraint"),
    });
    // The value the caller sent is in the detail of Postgres only, which is not kept.
    expect(JSON.stringify(problems)).not.toContain(NOWHERE);
  });

  it("answers 422 for a missing value and one a check refuses", async () => {
    const missing = await get("site").expect(422);
    expect(missing.body).toEqual({
      statusCode: 422,
      message: "A required value is missing.",
      fields: ["name"],
    });

    const negative = await get("site?name=Parc&size=-1").expect(422);
    expect(negative.body.message).toBe("A value breaks a rule of the data.");
  });

  it("names the column of a uniqueness that ignores letter case (#1173)", async () => {
    await get("mail?email=ann@x.fr&code=ab").expect(200);

    const email = await get("mail?email=Ann@X.fr&code=cd").expect(409);
    expect(email.body.fields).toEqual(["email"]);
    const code = await get("mail?email=bob@x.fr&code=AB").expect(409);
    expect(code.body.fields).toEqual(["code"]);
    // A reserved word, which Postgres quotes.
    await get("mail?email=eve@x.fr&code=ef&order=a").expect(200);
    const order = await get("mail?email=joe@x.fr&code=gh&order=A").expect(409);
    expect(order.body.fields).toEqual(["order"]);
  });

  it("answers 409 for a value already taken, and a row others still point to", async () => {
    await get("site?name=Parc").expect(200);

    const taken = await get(`site?name=Parc&id=${NOWHERE}`).expect(409);
    expect(taken.body).toEqual({
      statusCode: 409,
      message: "This value is already taken.",
      fields: ["name"],
    });

    await get(`visit?site=${SITE}`).expect(200);
    const pointed = await get("delete-site").expect(409);
    expect(pointed.body).toEqual({
      statusCode: 409,
      message: "This cannot be deleted or changed: other records still depend on it.",
    });
  });

  it("answers 409 for the delete of a row that `on delete restrict` keeps", async () => {
    const { body } = await get("restrict").expect(409);

    expect(body).toEqual({
      statusCode: 409,
      message: "This cannot be deleted or changed: other records still depend on it.",
    });
  });

  it.each([
    ["site?name=Lac&id=abc", "A value is not a valid uuid."],
    ["site?name=Lac&size=many", "A value is not a valid integer."],
    ["site?name=Lac&size=99999999999", "A number is out of range."],
  ])("answers 400 for a value its column cannot read: %s", async (path, message) => {
    const { body } = await get(path).expect(400);

    expect(body).toEqual({ statusCode: 400, message });
  });

  it.each([
    ["refusal_probe_state", "gone", "A value is not one of the allowed values."],
    ["date", "tomorrowish", "A value is not a valid date or time."],
    ["date", "2026-13-45", "A value is not a valid date or time."],
  ])("answers 400 for a value no %s: %s", async (type, value, message) => {
    const { body } = await get("cast").query({ type, value }).expect(400);

    expect(body).toEqual({ statusCode: 400, message });
  });

  it("answers 400 for a text longer than its column", async () => {
    const { body } = await get("code").expect(400);

    expect(body).toEqual({ statusCode: 400, message: "A text is too long." });
  });

  it("answers 400 for a null character, which no text holds", async () => {
    const { body } = await get("text").expect(400);

    expect(body.message).toBe("A text holds a character that cannot be stored.");
  });

  it("answers 503 for a statement refused because of another transaction", async () => {
    const { body } = await get("deadlock").expect(503);

    expect(body).toEqual({
      statusCode: 503,
      message: "The database was busy with other requests: send this one again.",
    });
  });

  it.each(["delete-site", "transaction"])(
    "answers 503 while the database cannot be reached: %s",
    async (path) => {
      const down = await startApp({
        controllers: [RefusalProbeController],
        override: (builder) =>
          builder.overrideProvider(DB).useValue(createDb(`postgres://app_rw:x@${nowhere}/app`)),
      });
      onTestFinished(() => down.close());

      const { body } = await request(down.getHttpServer()).get(`/refusal-probe/${path}`);

      expect(body).toEqual({ statusCode: 503, message: "The database is unavailable." });
    },
  );

  it("answers another error of the database as a 500, logged under what Postgres said", async () => {
    const logged = vi.spyOn(Logger.prototype, "error");
    try {
      const { body } = await get("missing").expect(500);

      expect(body).toEqual({ statusCode: 500, message: "Internal server error" });
      // Its title says why, not the statement: « Failed query: select … ».
      expect(logged).toHaveBeenCalledWith(
        expect.objectContaining({ code: "42P01" }),
        'relation "refusal_probe_nowhere" does not exist',
      );
    } finally {
      logged.mockRestore();
    }
  });

  // The values of a query are those of the caller: an email, a password hash.
  it("logs a value Postgres cannot read without the value it quotes", async () => {
    const logged = vi.spyOn(Logger.prototype, "warn");
    try {
      await get("cast?value=ada@example.com&type=integer").expect(400);

      expect(logged).toHaveBeenCalled();
      expect(inspect(logged.mock.calls, { depth: 10 })).not.toContain("ada@example.com");
    } finally {
      logged.mockRestore();
    }
  });
});
