import "reflect-metadata";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { defineProvider, defineRoute } from "../index";
import type { KnownPerson } from "../provider/people";
import { EXTENSION_USERS, ExtensionsModule, type PersonCheck, type SignedIn } from "./index";

// The routes of the extensions in a project whose table `clients` has the type Users (ADR 0100): the
// table says who may enter, whether or not the app has a guard of its own.

const table = vi.hoisted(() => ({
  name: "clients",
  rows: new Map<string, unknown>(),
  asked: [] as unknown[],
}));
vi.mock("../provider/project-people", () => ({
  people: {
    table: () => ({ name: table.name, id: "id", displayName: ["name"], blocked: ["blocked"] }),
    isAskedBy: (extension: string) => extension === "login",
    find: async (db: unknown, id: string) => {
      table.asked.push(db);
      return table.rows.get(id);
    },
  },
}));

const DB = Symbol("DB");
const signIn = (scheme: string) =>
  defineProvider({
    kind: "auth",
    name: scheme,
    authenticate: ({ headers }) => {
      const [said, id] = (headers.authorization ?? "").split(" ");
      return said === scheme && id ? { id } : null;
    },
  });
const me = defineRoute({
  method: "GET",
  path: "/me",
  access: "user",
  handle: ({ user }) => ({ status: 200, body: user }),
});

type Users = {
  checkPeople(check: PersonCheck): void;
  signedInOf(request: unknown): Promise<SignedIn | null>;
  userOf(request: unknown): Promise<unknown>;
};
let app: INestApplication;
let users: Users;

beforeEach(async () => {
  table.name = "clients";
  table.asked = [];
  const person = (id: string, blocked: boolean): [string, KnownPerson] => [
    id,
    { id, name: id, blocked },
  ];
  table.rows = new Map([person("5", false), person("6", true)]);
  const installed = { version: "1.0.0", settings: {}, routes: [], nodes: {} };
  const module = await Test.createTestingModule({
    imports: [
      {
        module: class DbModule {},
        global: true,
        providers: [{ provide: DB, useValue: "the database" }],
        exports: [DB],
      },
      ExtensionsModule.forRoot(
        [
          { ...installed, slug: "login", routes: [me], providers: [signIn("login")] },
          { ...installed, slug: "own-accounts", providers: [signIn("own")] },
        ],
        { services: { db: DB } },
      ),
    ],
  }).compile();
  app = module.createNestApplication();
  await app.init();
  users = app.get<Users>(EXTENSION_USERS);
});
afterEach(() => app.close());

const as = (authorization: string) =>
  request(app.getHttpServer()).get("/me").set("authorization", authorization);
const calling = (authorization: string) => ({ headers: { authorization }, socket: {} });

describe("who may enter, by the table of type Users", () => {
  it("lets in a person who has a row, read with the database of the app", async () => {
    await as("login 5").expect(200, { id: "5", roles: [] });
    expect(table.asked).toEqual(["the database"]);
  });

  it.each([
    ["a row that is gone", "login 9", 401],
    ["a person who is blocked", "login 6", 403],
    ["the same id from an extension that keeps its own accounts", "own 5", 401],
  ])("refuses %s, with no guard in the app", async (_, authorization, status) => {
    await as(authorization).expect(status);
    expect(await users.userOf(calling(authorization))).toBeNull();
    // What a guard made before the types asks: it would let them in.
    expect(await users.signedInOf(calling(authorization))).toBeNull();
  });

  it("refuses them before the app is asked, which cannot let them in", async () => {
    const check = vi.fn<PersonCheck>(async () => ({ role: "seller" }));
    users.checkPeople(check);
    await as("login 6").expect(403);
    await as("own 5").expect(401);
    expect(check).not.toHaveBeenCalled();
    await as("login 5").expect(200, { id: "5", roles: ["seller"] });
  });

  it("leaves auth_users to the app, which makes a row at the first call, but for who is blocked", async () => {
    table.name = "auth_users";
    await as("own new").expect(200);
    await as("own 6").expect(403);
  });
});
