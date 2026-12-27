import type { INestApplication } from "@nestjs/common";
import { authUsersTable, type Db } from "@repo/db";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { ActionDone, PersonExtension } from "#src/apps/extension-users";
import { People } from "#src/apps/user.guard";
import { DB } from "#src/database";
import { ADMIN_TEST_KEY, asAdmin, startApp } from "#src/testing";

const id = `person-extensions-${process.pid}`;
const both = (text: string) => ({ en: text, fr: text });
const login: PersonExtension = {
  extension: "acme--login",
  status: both("No password"),
  detail: null,
  failed: false,
  actions: [
    { key: "create-link", name: both("Create a link"), allows: [both("Opens it")], keeps: [] },
  ],
};
const done: ActionDone = { status: both("Created"), detail: null, copy: "https://shop.example/a" };

const extensions = {
  signedInOf: async () => null,
  checkPeople: () => {},
  extensionsOf: vi.fn(async () => [login]),
  actOn: vi.fn(async (): Promise<ActionDone | { refused: string } | undefined> => done),
};
const startWith = (runtime?: ConstructorParameters<typeof People>[1]) =>
  startApp({
    env: { ADMIN_API_KEY: ADMIN_TEST_KEY, ADMIN_DATA_WRITES: "off" },
    override: (builder) =>
      builder
        .overrideProvider(People)
        .useFactory({ factory: (own: Db) => new People(own, runtime), inject: [DB] }),
  });

const READ = `/admin/v1/people/extensions?id=${id}`;
const ACT = "/admin/v1/people/actions";
const asked = { id, extension: "acme--login", action: "create-link" };

let app: INestApplication;
let db: Db;
beforeAll(async () => {
  app = await startWith(extensions);
  db = app.get<Db>(DB);
  await db.insert(authUsersTable).values({ id, provider: "probe", name: "Ada" });
});
beforeEach(() => vi.clearAllMocks());
afterAll(async () => {
  await db.delete(authUsersTable).where(eq(authUsersTable.id, id));
  await app.close();
});

describe("what the extensions know of a person, through the admin API (revision 31)", () => {
  it("is given with the person, where the rows of the tables are read only", async () => {
    const { body } = await asAdmin(app, "get", READ).expect(200);

    expect(body).toEqual({ person: { id, name: "Ada" }, extensions: [login] });
    expect(extensions.extensionsOf).toHaveBeenCalledWith({ id, name: "Ada" });
  });

  it("gives what an action made, asked for that person alone", async () => {
    const { body } = await asAdmin(app, "post", ACT).send(asked).expect(200);

    expect(body).toEqual(done);
    expect(extensions.actOn).toHaveBeenCalledExactlyOnceWith(id, {
      extension: "acme--login",
      action: "create-link",
    });
  });

  it("says why the extension refuses, and that it has no such action", async () => {
    extensions.actOn.mockResolvedValueOnce({ refused: "This account is blocked" });
    const refused = await asAdmin(app, "post", ACT).send(asked).expect(409);
    expect(refused.body).toMatchObject({ message: "This account is blocked" });

    extensions.actOn.mockResolvedValueOnce(undefined);
    await asAdmin(app, "post", ACT).send(asked).expect(404);
  });

  it("runs nothing for a person who is not there, or without the admin key", async () => {
    await asAdmin(app, "get", `${READ}-nobody`).expect(404);
    await asAdmin(app, "post", ACT)
      .send({ ...asked, id: "nobody" })
      .expect(404);
    await asAdmin(app, "get", READ, "another-key").expect(401);
    await asAdmin(app, "post", ACT, "another-key").send(asked).expect(401);

    expect(extensions.extensionsOf).not.toHaveBeenCalled();
    expect(extensions.actOn).not.toHaveBeenCalled();
  });

  it("is empty with no extension, or with one made before the actions", async () => {
    const without = await startWith();
    const { body } = await asAdmin(without, "get", READ).expect(200);
    expect(body).toEqual({ person: { id, name: "Ada" }, extensions: [] });
    await asAdmin(without, "post", ACT).send(asked).expect(404);
    await without.close();
  });
});
