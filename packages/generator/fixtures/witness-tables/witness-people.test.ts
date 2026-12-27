// Copied into the API of the project with the extension that works on its tables: who may enter is
// what its table `clients` says, on its own routes and on those of the extension (ADR 0100).
import { Controller, Get, type INestApplication } from "@nestjs/common";
import { authUsersTable, clientsTable, type Db } from "@repo/db";
import { eq } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { Caller, type CurrentUser, ForUser } from "#src/apps/user.guard";
import { DB } from "#src/database";
import { ADMIN_TEST_KEY, asAdmin, startApp } from "#src/testing";

@Controller("probe-clients")
class ClientsController {
  @Get()
  @ForUser()
  me(@Caller() caller: CurrentUser) {
    return caller;
  }
}

let app: INestApplication;
let db: Db;
let id: string;

beforeAll(async () => {
  app = await startApp({
    controllers: [ClientsController],
    env: { ADMIN_API_KEY: ADMIN_TEST_KEY, ADMIN_DATA_WRITES: "off" },
  });
  db = app.get<Db>(DB);
});
const clean = () => db.delete(clientsTable).where(eq(clientsTable.courriel, "witness@example.fr"));
beforeEach(async () => {
  await clean();
  const [client] = await db
    .insert(clientsTable)
    .values({ prenom: "Léa", nom: "Morel", courriel: "witness@example.fr" })
    .returning();
  id = String(client!.id);
});
afterAll(async () => {
  await clean();
  await app.close();
});

describe.each([
  ["a route of the project", "/probe-clients"],
  ["a route of the extension", "/teams/me"],
])("%s", (_, path) => {
  const as = (client: string) => request(app.getHttpServer()).get(path).set("x-client-id", client);

  it("lets in who has a row, and copies no one into auth_users", async () => {
    const { body } = await as(id).expect(200);
    expect(body.id).toBe(id);
    expect(await db.select().from(authUsersTable).where(eq(authUsersTable.id, id))).toEqual([]);
  });

  it("refuses one whose row is gone, and an id the column cannot hold", async () => {
    await clean();
    await as(id).expect(401);
    await as("lea").expect(401);
    await as("99999999999").expect(401);
  });

  it("refuses one the admin API blocked, until it lets them in again", async () => {
    const block = (blocked: boolean) =>
      asAdmin(app, "patch", "/admin/v1/people").send({ id, blocked });
    await block(true).expect(200, { id, role: null, blocked: true });
    await as(id).expect(403);
    await block(false).expect(200);
    await as(id).expect(200);
  });
});

it("says to the console which table holds the people", async () => {
  const { body } = await asAdmin(app, "get", "/admin/v1/tables").expect(200);
  const held = body.tables.filter((table: { people?: object }) => table.people);
  expect(held.map(({ name, people }: { name: string; people: object }) => [name, people])).toEqual([
    ["clients", { id: "id", displayName: ["prenom", "nom"], blocked: ["bloque"] }],
  ]);
});

describe("the tab of the extensions on the row of a person", () => {
  const act = (asked: object = {}) =>
    asAdmin(app, "post", "/admin/v1/people/actions").send({
      id,
      extension: "nocode--teams",
      action: "create-an-invitation",
      ...asked,
    });

  it("has what the extension knows of them, and its action", async () => {
    const { body } = await asAdmin(app, "get", `/admin/v1/people/extensions?id=${id}`).expect(200);
    expect(body.person).toEqual({ id, name: "Léa Morel" });
    expect(body.extensions).toMatchObject([
      {
        extension: "nocode--teams",
        status: { en: "witness@example.fr" },
        detail: { en: "Léa Morel is in a team." },
        failed: false,
        actions: [{ key: "create-an-invitation", name: { fr: "Créer une invitation" } }],
      },
    ]);
  });

  it("runs the action on that row, and says why it is refused", async () => {
    const { body } = await act().expect(200);
    expect(body).toMatchObject({ copy: `invite-${id}-witness@example.fr` });
    await act({ action: "delete" }).expect(404);
    await act({ id: "99999999999" }).expect(404);

    await asAdmin(app, "patch", "/admin/v1/people").send({ id, blocked: true }).expect(200);
    const refused = await act().expect(409);
    expect(refused.body.message).toBe("This account is blocked");
  });
});
