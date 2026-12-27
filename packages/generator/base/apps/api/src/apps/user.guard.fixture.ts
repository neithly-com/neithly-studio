import { randomUUID } from "node:crypto";
import type { IncomingMessage } from "node:http";

import { Controller, Get, type INestApplication } from "@nestjs/common";
import { authUsersTable, type Db } from "@repo/db";
import { eq, like } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeAll, beforeEach } from "vitest";

import { Caller, type CurrentUser, ForUser, People } from "#src/apps/user.guard";
import { DB } from "#src/database";
import { startApp } from "#src/testing";

/**
 * Roles of the tests: those of the project are its own, and there may be none. A file of tests gives
 * them to `@repo/db` with `vi.mock`, which Vitest reads in that file alone.
 */
export const MANAGER = "test-manager" as never;
export const SELLER = "test-seller" as never;

/** The people of a file of tests, apart from any other in the database of the tests. */
const FILE = randomUUID().slice(0, 8);
export const id = (name: string) => `guard-${FILE}-${name}`;

type Check = (signedIn: { user: { id: string }; extension: string }) => Promise<unknown>;
/** What the guard gives the routes of the extensions to check their caller with. */
export let check: Check | undefined;

/** What the runtime of the extensions gives, with a token that says all: `Bearer <module> <id> <name>`. */
export const extensions = {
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

/** The core of the permissions, when a test installs it: what it says by person. */
export const core = {
  roles: new Map<string, string | null>(),
  down: false,
  installed: false,
  clearing: "up" as "up" | "down",
  /** How long the core takes to clear, so that two calls at once overlap. */
  clearMs: 0,
};
Object.assign(extensions, {
  personCreated: async (person: { id: string }) => {
    if (core.clearMs > 0) await new Promise((resolve) => setTimeout(resolve, core.clearMs));
    if (core.clearing === "down") throw new Error("The core cannot clear");
    if (core.installed) core.roles.delete(person.id);
  },
  setRoleOf: async (userId: string, role: string | null) => {
    if (!core.installed) return false;
    if (role === null) core.roles.delete(userId);
    else core.roles.set(userId, role);
    return true;
  },
  roleOf: async (userId: string) => {
    if (!core.installed) return undefined;
    if (core.down) throw new Error("The core is down");
    return core.roles.get(userId) ?? null;
  },
});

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

export let app: INestApplication;
export let db: Db;

/** Starts the application before the tests of the file that asks for it, and stops it after. */
export function startProbes() {
  beforeAll(async () => {
    app = await startApp({
      controllers: [ProbeController, ManagersController],
      // Not by the token of the runtime: a project with an extension has the real one there.
      override: (builder) =>
        builder
          .overrideProvider(People)
          .useFactory({ factory: (own: Db) => new People(own, extensions), inject: [DB] }),
    });
    db = app.get<Db>(DB);
  });
  beforeEach(() => db.delete(authUsersTable).where(like(authUsersTable.id, id("%"))));
  afterAll(async () => {
    await db.delete(authUsersTable).where(like(authUsersTable.id, id("%")));
    await app.close();
  });
}

export const call = (path: string, bearer?: string, server = app) => {
  const sent = request(server.getHttpServer()).get(`/probe/${path}`);
  return bearer === undefined ? sent : sent.set("authorization", `Bearer ${bearer}`);
};
export const personOf = async (name: string) =>
  (
    await db
      .select()
      .from(authUsersTable)
      .where(eq(authUsersTable.id, id(name)))
  )[0];
export const set = (name: string, values: Partial<typeof authUsersTable.$inferInsert>) =>
  db
    .update(authUsersTable)
    .set(values)
    .where(eq(authUsersTable.id, id(name)));
