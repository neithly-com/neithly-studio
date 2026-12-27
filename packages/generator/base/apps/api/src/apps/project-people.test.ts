import { authUsersTable } from "@repo/db";
import { eq } from "drizzle-orm";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { People } from "#src/apps/user.guard";
import {
  app,
  call,
  core,
  db,
  extensions,
  id,
  personOf,
  probesOf,
  startProbes,
} from "#src/apps/user.guard.fixture";

/** Roles of the tests: those of the project are its own, and there may be none. */
const { MANAGER, SELLER } = vi.hoisted(() => ({
  MANAGER: "test-manager" as never,
  SELLER: "test-seller" as never,
}));
vi.mock("@repo/db", async (original) => ({ ...(await original()), ROLES: [MANAGER, SELLER] }));
startProbes(probesOf({ manager: MANAGER, seller: SELLER }));

describe("with the people in a table of the project (ADR 0100)", () => {
  /** The table of type Users, as the runtime of the extensions reads it. */
  const clients = new Map<string, { id: string; name: string; blocked: boolean }>();
  const people = {
    table: { name: "clients", id: "id", displayName: ["nom"], blocked: ["bloque"] },
    own: true,
    isAskedBy: (extension: string) => extension === "basic",
    find: async (one: string) => clients.get(one),
    block: async () => undefined,
  };
  /** Set by the test, taken back after it: the app is that of the whole file. */
  const typed = extensions as typeof extensions & { people?: () => typeof people };

  beforeEach(() => {
    people.own = true;
    clients.clear();
    clients.set("5", { id: "5", name: "Lea Morel", blocked: false });
    typed.people = () => people;
  });
  afterEach(() => {
    delete typed.people;
    core.installed = false;
    core.roles.clear();
  });
  const copied = (one: string) =>
    db.select().from(authUsersTable).where(eq(authUsersTable.id, one));

  it("gives the caller by their row, its name and not that of the sign-in, and copies nothing", async () => {
    await call("anyone", "basic 5 Mallory").expect(200, { id: "5", name: "Lea Morel", role: null });
    expect(await copied("5")).toEqual([]);
  });

  it("refuses a person whose row is gone, and makes no one of them", async () => {
    clients.clear();
    await call("anyone", "basic 5").expect(401);
    expect(await copied("5")).toEqual([]);
  });

  it("refuses a blocked person, from the next call on", async () => {
    await call("anyone", "basic 5").expect(200);
    clients.set("5", { id: "5", name: "Lea Morel", blocked: true });
    await call("anyone", "basic 5").expect(403);
  });

  it("refuses the same id from an extension that keeps its own accounts", async () => {
    await call("anyone", "github 5").expect(401);
  });

  it("takes the role of the Permissions core alone", async () => {
    await call("manager", "basic 5").expect(403);
    core.installed = true;
    core.roles.set("5", MANAGER as string);
    await call("manager", "basic 5").expect(200);
  });

  it("lends that person to the test mode, and no one else", async () => {
    const lent = await app.get(People).lend("5");
    const { body } = await request(app.getHttpServer())
      .get("/probe/anyone")
      .set(lent!.headers)
      .expect(200);
    expect(body).toMatchObject({ id: "5", name: "Lea Morel" });
    expect(await app.get(People).lend(id("ada"))).toBeNull();
  });

  it("keeps auth_users as it was when it has the type, a linked column blocking too", async () => {
    people.own = false;
    clients.clear();
    await call("anyone", `github ${id("ada")} Ada`).expect(200);
    expect(await personOf("ada")).toMatchObject({ provider: "github", name: "Ada" });
    clients.set(id("ada"), { id: id("ada"), name: "Ada", blocked: true });
    await call("anyone", `github ${id("ada")}`).expect(403);
  });
});
