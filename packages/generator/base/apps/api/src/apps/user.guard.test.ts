import type { IncomingMessage } from "node:http";

import { Controller, Get, Global, type INestApplication, Module, Req } from "@nestjs/common";
import { authUsersTable, type Db } from "@repo/db";
import { eq, like } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { Caller, type CurrentUser, ForUser, TEST_CALLER_HEADER } from "#src/apps/user.guard";
import { DB } from "#src/database";
import { ADMIN_TEST_KEY, asAdmin, startApp } from "#src/testing";

/** Roles of the tests: those of the project are its own, and there may be none. */
const { MANAGER, SELLER } = vi.hoisted(() => ({
  MANAGER: "test-manager" as never,
  SELLER: "test-seller" as never,
}));
vi.mock("@repo/db", async (original) => ({ ...(await original()), ROLES: [MANAGER, SELLER] }));

/** The people of this file, apart from any other in the database of the tests. */
const id = (name: string) => `guard-${process.pid}-${name}`;

type Check = (signedIn: { user: { id: string }; extension: string }) => Promise<unknown>;
let check: Check | undefined;

/** What the runtime of the extensions gives, with a token that says all: `Bearer <module> <id> <name>`. */
const extensions = {
  signedInOf: async (incoming: IncomingMessage) => {
    const [scheme, extension, user, name] = (incoming.headers.authorization ?? "").split(" ");
    if (extension === "broken") throw new Error("The module of the sign-in is down");
    return scheme === "Bearer" && extension && user
      ? { extension, user: { id: user, ...(name && { name }) } }
      : null;
  },
  checkPeople: (given: Check) => {
    check = given;
  },
};

@Global()
@Module({
  providers: [{ provide: Symbol.for("nocode.extension-users"), useValue: extensions }],
  exports: [Symbol.for("nocode.extension-users")],
})
class SignInModule {}

@Controller("probe")
class ProbeController {
  @Get("anyone")
  @ForUser()
  anyone(@Caller() currentUser: CurrentUser) {
    return currentUser;
  }

  @Get("manager")
  @ForUser({ roles: [MANAGER] })
  manager(@Caller() currentUser: CurrentUser) {
    return currentUser;
  }

  @Get("either")
  @ForUser({ roles: [MANAGER, SELLER] })
  either() {
    return {};
  }

  @Get("unguarded")
  unguarded(@Caller() currentUser: CurrentUser) {
    return currentUser;
  }
}

@Controller("probe-managers")
@ForUser({ roles: [MANAGER] })
class ManagersController {
  @Get()
  all() {
    return {};
  }

  @Get("restated")
  @ForUser()
  restated() {
    return {};
  }
}

/** The words the test mode calls a route with, as the route gets them. */
const words: (string | string[] | undefined)[] = [];

@Controller("probe-words")
class WordsController {
  @Get("me")
  @ForUser()
  probeMe(@Caller() currentUser: CurrentUser, @Req() incoming: IncomingMessage) {
    words.push(incoming.headers[TEST_CALLER_HEADER]);
    return currentUser;
  }

  @Get("public")
  probePublic(@Req() incoming: IncomingMessage) {
    words.push(incoming.headers[TEST_CALLER_HEADER]);
    return {};
  }
}

let app: INestApplication;
let db: Db;

beforeAll(async () => {
  app = await startApp({
    env: { ADMIN_API_KEY: ADMIN_TEST_KEY },
    controllers: [ProbeController, ManagersController, WordsController],
    imports: [SignInModule],
  });
  db = app.get<Db>(DB);
});
beforeEach(() => db.delete(authUsersTable).where(like(authUsersTable.id, id("%"))));
afterAll(async () => {
  await db.delete(authUsersTable).where(like(authUsersTable.id, id("%")));
  await app.close();
});

const call = (path: string, bearer?: string, server = app) => {
  const sent = request(server.getHttpServer()).get(`/probe/${path}`);
  return bearer === undefined ? sent : sent.set("authorization", `Bearer ${bearer}`);
};
const personOf = async (name: string) =>
  (
    await db
      .select()
      .from(authUsersTable)
      .where(eq(authUsersTable.id, id(name)))
  )[0];
const set = (name: string, values: Partial<typeof authUsersTable.$inferInsert>) =>
  db
    .update(authUsersTable)
    .set(values)
    .where(eq(authUsersTable.id, id(name)));

describe("a route for a signed-in user", () => {
  it("gives the caller to the route, known at their first call and without a role", async () => {
    await call("anyone", `basic ${id("ada")} Ada`).expect(200, {
      id: id("ada"),
      name: "Ada",
      role: null,
    });
    expect(await personOf("ada")).toMatchObject({
      provider: "basic",
      name: "Ada",
      role: null,
      blocked: false,
    });
  });

  it("keeps the last name the module gave, and works with a module that gives none", async () => {
    await call("anyone", `basic ${id("ada")}`).expect(200, {
      id: id("ada"),
      name: null,
      role: null,
    });
    await call("anyone", `basic ${id("ada")} Ada`).expect(200);
    const { body } = await call("anyone", `basic ${id("ada")}`).expect(200);
    expect(body.name).toBe("Ada");
  });

  it("refuses a call no module recognises with a 401, and makes no one of it", async () => {
    await call("anyone").expect(401);
    await call("anyone", "").expect(401);
    await request(app.getHttpServer()).get("/probe/anyone").set("x-user-id", id("ada")).expect(401);
    expect(await personOf("ada")).toBeUndefined();
  });

  it("makes one person of two first calls at once", async () => {
    const answers = await Promise.all(
      Array.from({ length: 5 }, () => call("anyone", `basic ${id("ada")} Ada`)),
    );
    expect(answers.map(({ status }) => status)).toEqual([200, 200, 200, 200, 200]);
  });
});

describe("a route for some roles", () => {
  it("keeps the roles its controller names, though the route asks for a signed-in user alone", async () => {
    const get = (path: string) =>
      request(app.getHttpServer())
        .get(`/probe-managers${path}`)
        .set("authorization", `Bearer basic ${id("ada")}`);
    await get("").expect(403);
    await get("/restated").expect(403);
    await set("ada", { role: MANAGER });
    await get("").expect(200);
    await get("/restated").expect(200);
  });

  it("lets in any of the roles it names, and answers 403 to the others", async () => {
    const ada = `basic ${id("ada")}`;
    await call("manager", ada).expect(403);
    await set("ada", { role: SELLER });
    await call("manager", ada).expect(403);
    await call("either", ada).expect(200);
    await set("ada", { role: MANAGER });
    const { body } = await call("manager", ada).expect(200);
    expect(body.role).toBe(MANAGER);
  });

  it("refuses from the next call on once the role is taken away, with the same token", async () => {
    const ada = `basic ${id("ada")}`;
    await call("anyone", ada);
    await set("ada", { role: MANAGER });
    await call("manager", ada).expect(200);
    await set("ada", { role: null });
    await call("manager", ada).expect(403);
  });

  it("takes a role the project no longer has as none", async () => {
    const ada = `basic ${id("ada")}`;
    await call("anyone", ada);
    await set("ada", { role: "gone" as never });
    await call("manager", ada).expect(403);
    const { body } = await call("anyone", ada).expect(200);
    expect(body.role).toBeNull();
  });
});

describe("what never lets a call through", () => {
  it("a blocked person, from the next call on, on every route", async () => {
    const ada = `basic ${id("ada")}`;
    await call("anyone", ada).expect(200);
    await set("ada", { role: MANAGER, blocked: true });
    await call("anyone", ada).expect(403);
    await call("manager", ada).expect(403);
    await set("ada", { blocked: false });
    await call("manager", ada).expect(200);
  });

  it("the same id from another module: it would take the role of the first person", async () => {
    await call("anyone", `basic ${id("ada")}`).expect(200);
    await set("ada", { role: MANAGER });
    await call("manager", `github ${id("ada")}`).expect(401);
    await call("anyone", `github ${id("ada")}`).expect(401);
  });

  it("a module that fails, or a project where none is installed", async () => {
    await call("anyone", `broken ${id("ada")}`).expect(500);
    const bare = await startApp({ controllers: [ProbeController] });
    await call("anyone", `basic ${id("ada")}`, bare).expect(401);
    await bare.close();
  });

  it("a table that cannot be read", async () => {
    const select = vi.spyOn(db, "select").mockImplementation(() => {
      throw new Error("Postgres is down");
    });
    const { status } = await call("anyone", `basic ${id("ada")}`);
    select.mockRestore();
    expect(status).toBeGreaterThanOrEqual(500);
  });

  it("a route that reads its caller without asking for one", async () => {
    await call("unguarded", `basic ${id("ada")}`).expect(500);
  });
});

describe("the routes of the extensions", () => {
  it("are given the same check: the role of the table, and the refusal of a blocked person", async () => {
    const ada = { user: { id: id("ada"), roles: [MANAGER] }, extension: "basic" };
    expect(await check?.(ada)).toMatchObject({ role: null });
    await set("ada", { role: SELLER });
    expect(await check?.(ada)).toMatchObject({ role: SELLER });
    await set("ada", { blocked: true });
    expect(await check?.(ada)).toMatchObject({ refused: { status: 403 } });
  });
});

// piece:engine
describe("a route called as a person by the test mode (revision 27)", () => {
  const send = (path: string, more: object) =>
    asAdmin(app, "post", "/admin/v1/test/request").send({
      method: "GET",
      path: `/probe-words/${path}`,
      ...more,
    });

  beforeEach(() =>
    db.insert(authUsersTable).values([
      { id: id("lea"), provider: "probe", name: "Lea" },
      { id: id("marc"), provider: "probe", name: "Marc", blocked: true },
    ]),
  );

  it("gives the route that person, without their token", async () => {
    const { body } = await send("me", { as: id("lea") }).expect(200);

    expect(body.status).toBe(200);
    expect(JSON.parse(body.body)).toEqual({ id: id("lea"), name: "Lea", role: null });
  });

  it("is refused by the route as anyone is: 403 when blocked, 401 without a person", async () => {
    expect((await send("me", { as: id("marc") })).body.status).toBe(403);
    expect((await send("me", {})).body.status).toBe(401);
  });

  it("answers 404 for someone who never signed in, and calls nothing", async () => {
    const before = words.length;
    await send("public", { as: id("nobody") }).expect(404);

    expect(words).toHaveLength(before);
  });

  it("lets no one in by the header alone: an id, or a word that served or was left", async () => {
    await send("me", { as: id("lea") }).expect(200);
    const served = words.at(-1);
    await send("public", { as: id("lea") }).expect(200);
    const left = words.at(-1);
    expect(left).not.toBe(served);

    for (const word of [served, left, id("lea"), "undefined"]) {
      await request(app.getHttpServer())
        .get("/probe-words/me")
        .set(TEST_CALLER_HEADER, String(word))
        .expect(401);
    }
  });
});
// end piece:engine
