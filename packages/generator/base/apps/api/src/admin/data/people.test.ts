import type { INestApplication } from "@nestjs/common";
import { authUsersTable, type Db } from "@repo/db";
import { eq, like } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { DB } from "#src/database";
import { ADMIN_TEST_KEY, asAdmin, startApp } from "#src/testing";

/** A role of the tests: those of the project are its own, and there may be none. */
const { MANAGER } = vi.hoisted(() => ({ MANAGER: "test-manager" as never }));
vi.mock("@repo/db", async (original) => ({ ...(await original()), ROLES: [MANAGER] }));

const PATH = "/admin/v1/people";
const id = (name: string) => `people-${process.pid}-${name}`;

let app: INestApplication;
let db: Db;

beforeAll(async () => {
  // Closed for the rows of the tables, as in production.
  app = await startApp({ env: { ADMIN_API_KEY: ADMIN_TEST_KEY, ADMIN_DATA_WRITES: "off" } });
  db = app.get<Db>(DB);
});
beforeEach(async () => {
  await db.delete(authUsersTable).where(like(authUsersTable.id, id("%")));
  await db.insert(authUsersTable).values([
    { id: id("lea"), provider: "probe", name: "Lea" },
    { id: id("marc"), provider: "probe", name: "Marc" },
  ]);
});
afterAll(async () => {
  await db.delete(authUsersTable).where(like(authUsersTable.id, id("%")));
  await app.close();
});

const personOf = async (name: string) =>
  (
    await db
      .select()
      .from(authUsersTable)
      .where(eq(authUsersTable.id, id(name)))
  )[0];

describe("the access of a person through the admin API (revision 25)", () => {
  it("gives a role to that person alone, where the rows of the tables are read only", async () => {
    const { body } = await asAdmin(app, "patch", PATH)
      .send({ id: id("lea"), role: MANAGER })
      .expect(200);

    expect(body).toEqual({ id: id("lea"), role: MANAGER, blocked: false });
    expect(await personOf("lea")).toMatchObject({ role: MANAGER, blocked: false, name: "Lea" });
    expect(await personOf("marc")).toMatchObject({ role: null, blocked: false });
    await asAdmin(app, "patch", "/admin/v1/tables/auth_users/rows")
      .send({ key: { id: id("lea") }, values: { role: null } })
      .expect(403);
  });

  it("blocks without touching the role, then takes the role away without unblocking", async () => {
    await asAdmin(app, "patch", PATH)
      .send({ id: id("lea"), role: MANAGER })
      .expect(200);

    const blocked = await asAdmin(app, "patch", PATH).send({ id: id("lea"), blocked: true });
    const without = await asAdmin(app, "patch", PATH).send({ id: id("lea"), role: null });

    expect(blocked.body).toEqual({ id: id("lea"), role: MANAGER, blocked: true });
    expect(without.body).toEqual({ id: id("lea"), role: null, blocked: true });
  });

  it.each([
    ["a role the code does not list", { role: "test-unknown" }],
    ["nothing to change", {}],
    ["another column", { role: MANAGER, name: "Mallory" }],
    ["blocked as a text", { blocked: "true" }],
  ])("refuses %s, and writes nothing", async (_, change) => {
    await asAdmin(app, "patch", PATH)
      .send({ id: id("lea"), ...change })
      .expect(400);

    expect(await personOf("lea")).toMatchObject({ role: null, blocked: false, name: "Lea" });
  });

  it("answers 404 for someone who never signed in, and makes no row", async () => {
    await asAdmin(app, "patch", PATH)
      .send({ id: id("nobody"), role: MANAGER })
      .expect(404);

    expect(await personOf("nobody")).toBeUndefined();
  });

  it("asks the admin key", async () => {
    await asAdmin(app, "patch", PATH, "another-key")
      .send({ id: id("lea"), role: MANAGER })
      .expect(401);

    expect(await personOf("lea")).toMatchObject({ role: null });
  });

  it("is listed by the features of the app", async () => {
    const { body } = await asAdmin(app, "get", "/admin/v1/meta").expect(200);

    expect(body.revision).toBeGreaterThanOrEqual(25);
    expect(body.features).toContain("people");
  });
});
