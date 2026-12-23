import { once } from "node:events";
import type { AddressInfo } from "node:net";

import type { INestApplication } from "@nestjs/common";
import {
  accountsTable,
  type Db,
  invitationProjectsTable,
  invitationsTable,
  projectMembersTable,
  projectsTable,
  repositoriesTable,
  applicationsTable,
  deploymentsTable,
  environmentsTable,
} from "@repo/db";
import { eq, sql } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { WebSocket } from "ws";

import { AccountsService } from "#src/accounts/accounts.service";
import { GithubClient } from "#src/accounts/github-client";
import { NO_PASSWORD } from "#src/accounts/passwords";
import { SESSION_COOKIE } from "#src/accounts/session-cookie";
import { DB } from "#src/database";
import { nowhere, startApp } from "#src/testing";

// Alone in its group (vitest.config.ts): it needs accounts and projects that no other file empties.
let app: INestApplication;
let db: Db;
let port: number;

const SECRET = "ab".repeat(32);
const NEW = { name: "Grace", email: "grace@example.com", password: "a new password" };
const MISSING = "00000000-0000-7000-8000-000000000000";

/** GitHub, for an invitation accepted with it: every code is the same person. */
const github = {
  enabled: () => true,
  authorizeUrl: (_redirect: string, state: string) => `https://github.com/?state=${state}`,
  identityOf: async () => ({ id: 7, login: "ada", name: "Ada L.", email: "ada@github.example" }),
};

const start = (secret = SECRET) =>
  startApp({
    sessions: "real",
    env: { ENVIRONMENT_KEYS_SECRET: secret, EXECUTOR_URL: `http://${nowhere}` },
    override: (builder) => builder.overrideProvider(GithubClient).useValue(github),
  });

beforeAll(async () => {
  app = await start();
  db = app.get<Db>(DB);
  await app.listen(0, "127.0.0.1");
  port = (app.getHttpServer().address() as AddressInfo).port;
});

afterAll(async () => {
  await db?.delete(accountsTable);
  await db?.delete(projectsTable);
  await app?.close();
});

const api = () => request(app.getHttpServer());

/** An account and its session, made without its password: scrypt is slow on purpose. */
async function signedIn(role: string) {
  const [row] = await db
    .insert(accountsTable)
    .values({ email: `${role}@example.com`, name: role, passwordHash: NO_PASSWORD, role })
    .returning();
  const token = await app.get(AccountsService).openSession(row!.id, null);
  return { id: row!.id, cookie: `${SESSION_COOKIE}=${token}` };
}

function cookieOf(response: request.Response) {
  return String(response.headers["set-cookie"]![0]).split(";")[0]!;
}

async function project(slug: string) {
  const [row] = await db.insert(projectsTable).values({ slug, name: slug }).returning();
  return row!.id;
}

const assign = (accountId: string, ...projectIds: string[]) =>
  db.insert(projectMembersTable).values(projectIds.map((projectId) => ({ projectId, accountId })));

const seenBy = async (headers: Record<string, string>) =>
  (await api().get("/projects").set(headers).expect(200)).body.projects.map(
    ({ slug }: { slug: string }) => slug,
  );

async function keyOf(cookie: string, readOnly = false) {
  const { body } = await api()
    .post("/account/api-keys")
    .set("Cookie", cookie)
    .send({ name: "Assistant", readOnly })
    .expect(201);
  return { Authorization: `Bearer ${body.key}` };
}

type Person = { id: string; cookie: string };
let admin: Person;
let developer: Person;
let reader: Person;
let shop: string;
let secret: string;

beforeEach(async () => {
  await db.delete(accountsTable);
  await db.delete(projectsTable);
  admin = await signedIn("admin");
  developer = await signedIn("developer");
  reader = await signedIn("reader");
  shop = await project("shop");
  secret = await project("secret");
});

/** Every route of the application, as Express holds them: `GET /projects/:projectId`. */
function routes() {
  const { stack } = (
    app.getHttpAdapter().getInstance() as {
      router: {
        stack: { route?: { path: string | string[]; methods: Record<string, boolean> } }[];
      };
    }
  ).router;
  return stack.flatMap(({ route }) =>
    route
      ? [route.path]
          .flat()
          .flatMap((path) => Object.keys(route.methods).map((method) => ({ method, path })))
      : [],
  );
}

describe("the projects an account reaches", () => {
  it("shows an admin every project, and the others those they are assigned to", async () => {
    await assign(developer.id, shop);
    expect(await seenBy({ Cookie: admin.cookie })).toEqual(["secret", "shop"]);
    expect(await seenBy({ Cookie: developer.cookie })).toEqual(["shop"]);
    expect(await seenBy({ Cookie: reader.cookie })).toEqual([]);
  });

  it("names the project of every route under projects/ `projectId`, which the guard reads", () => {
    const others = routes().filter(
      ({ path }) => path.startsWith("/projects/:") && !path.startsWith("/projects/:projectId"),
    );
    expect(others).toEqual([]);
    // The walk sees the routes: without this, an empty list would prove nothing.
    expect(
      routes().filter(({ path }) => path.startsWith("/projects/:projectId")).length,
    ).toBeGreaterThan(90);
  });

  it("answers 404 on every route of a project of others, as if it did not exist", async () => {
    await assign(developer.id, shop);
    const answers: Record<string, unknown> = {};
    for (const { method, path } of routes()) {
      if (!path.startsWith("/projects/:projectId")) continue;
      const send = api();
      const url = path.replace(":projectId", secret).replaceAll(/:\w+/g, MISSING);
      const response = await send[method as "get"](url)
        .set("Cookie", developer.cookie)
        .send(method === "get" ? undefined : {});
      if (response.status !== 404 || response.body.problem !== "no_such_project") {
        answers[`${method} ${path}`] = [response.status, response.body];
      }
    }
    expect(answers).toEqual({});
    expect(await db.select().from(projectsTable)).toHaveLength(2);
  });

  it("gives an unknown project and one of others the same answer", async () => {
    const [unknown, others] = await Promise.all(
      [MISSING, secret].map((id) =>
        api().get(`/projects/${id}/views`).set("Cookie", developer.cookie).expect(404),
      ),
    );
    expect(others!.body).toEqual(unknown!.body);
    await api().get("/projects/nothing/views").set("Cookie", developer.cookie).expect(400);
  });

  it("opens the routes of a project they are assigned to, each with their role", async () => {
    await assign(developer.id, shop);
    await assign(reader.id, shop);
    const rename = { name: "Renamed" };
    await api().get(`/projects/${shop}/views`).set("Cookie", reader.cookie).expect(200);
    await api().patch(`/projects/${shop}`).set("Cookie", reader.cookie).send(rename).expect(403);
    await api().patch(`/projects/${shop}`).set("Cookie", developer.cookie).send(rename).expect(200);
    await api()
      .patch(`/projects/${secret}`)
      .set("Cookie", admin.cookie)
      .send({ name: "Renamed too" })
      .expect(200);
  });

  it("names the project that has a name only to who reaches it", async () => {
    await assign(developer.id, shop);
    const [other] = await db.select().from(projectsTable).where(eq(projectsTable.id, secret));

    const { body } = await api()
      .patch(`/projects/${shop}`)
      .set("Cookie", developer.cookie)
      .send({ name: other!.name })
      .expect(409);
    const { body: said } = await api()
      .patch(`/projects/${shop}`)
      .set("Cookie", admin.cookie)
      .send({ name: other!.name })
      .expect(409);

    expect(body.problem).toBe("project_name_unavailable");
    expect(body).not.toHaveProperty("values");
    expect(said).toMatchObject({ problem: "project_name_taken", values: { name: other!.name } });
  });

  it("reads the projects again at each request: one taken away closes at once", async () => {
    await assign(developer.id, shop);
    await api().get(`/projects/${shop}/views`).set("Cookie", developer.cookie).expect(200);
    await api()
      .patch(`/people/${developer.id}`)
      .set("Cookie", admin.cookie)
      .send({ role: "developer", projectIds: [] })
      .expect(200);
    await api().get(`/projects/${shop}/views`).set("Cookie", developer.cookie).expect(404);
  });

  it("notes a change of the projects of a person, and who made it", async () => {
    const change = (projectIds?: string[]) =>
      api()
        .patch(`/people/${developer.id}`)
        .set("Cookie", admin.cookie)
        .send({ role: "developer", ...(projectIds && { projectIds }) })
        .expect(200);
    const noted = async () => {
      const { body } = await api()
        .get("/account/security-log")
        .set("Cookie", developer.cookie)
        .expect(200);
      return body.events.filter(({ kind }: { kind: string }) => kind === "projects_changed");
    };
    await change([shop, secret]);
    // The same projects, in another order or not sent at all, change nothing.
    await change([secret, shop]);
    await change();
    expect(await noted()).toMatchObject([{ actorName: "admin" }]);
    await change([]);
    expect(await noted()).toHaveLength(2);
  });

  it("gives a key the projects of its account, and no other", async () => {
    await assign(developer.id, shop);
    const key = await keyOf(developer.cookie);
    expect(await seenBy(key)).toEqual(["shop"]);
    await api().get(`/projects/${shop}/views`).set(key).expect(200);
    await api().get(`/projects/${secret}/views`).set(key).expect(404);
  });

  it("gives a read only key of an admin every project, though it acts as a reader", async () => {
    const key = await keyOf(admin.cookie, true);
    expect(await seenBy(key)).toEqual(["secret", "shop"]);
    await api().get(`/projects/${secret}/views`).set(key).expect(200);
    await api().patch(`/projects/${secret}`).set(key).send({ name: "No" }).expect(403);
  });

  it("lets only an admin make a project, with a key that writes too", async () => {
    for (const { cookie } of [developer, reader]) {
      const { body } = await api().post("/projects").set("Cookie", cookie).send({}).expect(403);
      expect(body.problem).toMatch(/^(admin_only|reader_read_only)$/);
    }
    await api()
      .post("/projects")
      .set(await keyOf(developer.cookie))
      .send({ name: "By key", applications: [] })
      .expect(403);
    await api()
      .post("/projects")
      .set(await keyOf(admin.cookie))
      .send({ name: "By key", applications: [] })
      .expect(201);
  });

  // Every project of the tool gets an extension, those of others included.
  it("lets only an admin import or remove an extension", async () => {
    for (const { cookie } of [developer, reader]) {
      const imported = await api().post("/extensions").set("Cookie", cookie).send({}).expect(403);
      expect(imported.body.problem).toMatch(/^(admin_only|reader_read_only)$/);
      await api().delete("/extensions/fastapi").set("Cookie", cookie).expect(403);
    }
    await api().post("/extensions").set("Cookie", admin.cookie).send({}).expect(400);
    // An admin's key too: this asks the role, not someone signed in.
    await api()
      .post("/extensions")
      .set(await keyOf(admin.cookie))
      .send({})
      .expect(400);
  });

  it("answers nobody while the tool has no account (ADR 0088)", async () => {
    await db.delete(accountsTable);
    await api().post("/extensions").send({}).expect(401);
    await api().get("/projects").expect(401);
    await api().get(`/projects/${secret}/views`).expect(401);
    await api().post("/projects").send({ name: "First", applications: [] }).expect(401);
  });

  it("sends the kept key of a project to those who reach it alone, asked in a body", async () => {
    const test = (cookie: string) =>
      api()
        .post("/connection-tests")
        .set("Cookie", cookie)
        .send({
          type: "api",
          url: `http://${nowhere}`,
          stored: { projectId: shop, environmentId: MISSING, applicationId: MISSING },
        });
    expect((await test(developer.cookie).expect(404)).body.problem).toBe("no_such_project");
    // Assigned, they are told of the key: this project has none.
    await assign(developer.id, shop);
    expect((await test(developer.cookie).expect(400)).body.problem).toBe("no_key_here");
    expect((await test(admin.cookie).expect(400)).body.problem).toBe("no_key_here");
  });

  it("leaves the projects of others out of what the extensions serve", async () => {
    await assign(developer.id, shop);
    await db.insert(repositoriesTable).values([{ projectId: shop }, { projectId: secret }]);
    // No executor answers here: each project that is looked into counts as unread.
    const unread = async ({ cookie }: Person) =>
      (await api().get("/extensions").set("Cookie", cookie).expect(200)).body.unread;
    expect(await unread(admin)).toBe(2);
    expect(await unread(developer)).toBe(1);
    expect(await unread(reader)).toBe(0);
  });

  it("names who typed the last save of a draft, until their account is gone", async () => {
    await db.insert(repositoriesTable).values({ projectId: shop });
    await assign(developer.id, shop);
    const typist = await signedIn("typist");
    await assign(typist.id, shop);
    const draft = { branch: "main", path: "README.md" };
    await api()
      .put(`/projects/${shop}/repository/drafts`)
      .set("Cookie", typist.cookie)
      .send({ ...draft, content: "# One\n", base: "a".repeat(40), baseSha: null })
      .expect(200);
    const read = async (cookie = developer.cookie) => {
      const { body } = await api()
        .get(`/projects/${shop}/repository/drafts/file`)
        .query(draft)
        .set("Cookie", cookie)
        .expect(200);
      return { name: body.savedByName, me: body.savedByMe };
    };
    expect(await read()).toEqual({ name: "typist", me: false });
    expect(await read(typist.cookie)).toEqual({ name: "typist", me: true });
    await db.delete(accountsTable).where(eq(accountsTable.id, typist.id));
    expect(await read()).toEqual({ name: null, me: false });
  });

  it("closes the language server of a project of others, and opens that of theirs", async () => {
    await assign(developer.id, shop);
    const open = (id: string, cookie?: string) => {
      const socket = new WebSocket(
        `ws://127.0.0.1:${port}/projects/${id}/repository/lsp?branch=dev`,
        { headers: { origin: `http://127.0.0.1:${port}`, ...(cookie ? { cookie } : {}) } },
      );
      socket.on("error", () => {});
      return socket;
    };
    const refusal = async (socket: WebSocket) =>
      ((await once(socket, "unexpected-response")) as [unknown, { statusCode: number }])[1]
        .statusCode;
    expect(await refusal(open(secret, developer.cookie))).toBe(404);
    expect(await refusal(open(shop))).toBe(401);
    // Past the check: the project has no repository, which the relay says with a close of its own.
    expect((await once(open(shop, developer.cookie), "close"))[0]).toBe(4404);
    expect((await once(open(secret, admin.cookie), "close"))[0]).toBe(4404);
  });
});

describe("the last opening of a project", () => {
  const lastOpened = async () => {
    const { body } = await api().get("/projects").set("Cookie", admin.cookie).expect(200);
    return body.projects.find(({ id }: { id: string }) => id === shop).lastOpened;
  };

  it("keeps who opened it last, a reader too, and names them to the others", async () => {
    await assign(developer.id, shop);
    await assign(reader.id, shop);
    expect(await lastOpened()).toBeNull();
    await api().post(`/projects/${shop}/opened`).set("Cookie", developer.cookie).expect(204);
    await api().post(`/projects/${shop}/opened`).set("Cookie", reader.cookie).expect(204);
    expect(await lastOpened()).toEqual({
      at: expect.any(String),
      by: { id: reader.id, name: "reader" },
    });
  });

  it("keeps the date with no name once the account is removed", async () => {
    await assign(developer.id, shop);
    await api().post(`/projects/${shop}/opened`).set("Cookie", developer.cookie).expect(204);
    await db.delete(accountsTable).where(eq(accountsTable.id, developer.id));
    expect(await lastOpened()).toEqual({ at: expect.any(String), by: null });
  });

  it("is not kept for a key, nor for a project the viewer does not reach", async () => {
    const key = await keyOf(admin.cookie);
    await api().post(`/projects/${shop}/opened`).set(key).expect(204);
    await api().post(`/projects/${shop}/opened`).set("Cookie", developer.cookie).expect(404);
    expect(await lastOpened()).toBeNull();
  });
});

describe("assigning the projects", () => {
  const change = (person: Person, body: object, by = admin) =>
    api().patch(`/people/${person.id}`).set("Cookie", by.cookie).send(body);

  it("replaces the role and the projects of a person together, and lists them", async () => {
    await assign(reader.id, shop);
    const { body } = await change(reader, {
      role: "developer",
      projectIds: [secret, secret],
    }).expect(200);
    expect(body).toMatchObject({ role: "developer", projectIds: [secret] });
    const { body: list } = await api().get("/people").set("Cookie", admin.cookie).expect(200);
    expect(
      Object.fromEntries(
        list.people.map((one: { name: string; projectIds: string[] }) => [
          one.name,
          one.projectIds,
        ]),
      ),
    ).toEqual({ admin: [], developer: [], reader: [secret] });
  });

  it("keeps the projects when only the role is sent, through a time as an admin", async () => {
    await assign(developer.id, shop);
    await change(developer, { role: "admin" }).expect(200);
    expect(await seenBy({ Cookie: developer.cookie })).toEqual(["secret", "shop"]);
    await change(developer, { role: "developer" }).expect(200);
    expect(await seenBy({ Cookie: developer.cookie })).toEqual(["shop"]);
  });

  it("changes nothing when a project is gone, nor when it would leave no admin", async () => {
    await assign(reader.id, shop);
    const { body } = await change(reader, {
      role: "developer",
      projectIds: [secret, MISSING],
    }).expect(404);
    expect(body.problem).toBe("no_such_project");
    await change(admin, { role: "reader", projectIds: [shop] }).expect(409);
    const rows = await db.select().from(accountsTable).where(eq(accountsTable.id, reader.id));
    expect(rows[0]!.role).toBe("reader");
    expect(await db.select().from(projectMembersTable)).toMatchObject([
      { accountId: reader.id, projectId: shop },
    ]);
  });

  it("is refused to a developer, to a key, and for what is no project", async () => {
    const body = { role: "developer", projectIds: [secret] };
    await change(developer, body, developer).expect(403);
    await api()
      .patch(`/people/${developer.id}`)
      .set(await keyOf(admin.cookie))
      .send(body)
      .expect(403);
    await change(developer, { role: "developer", projectIds: ["shop"] }).expect(400);
  });

  it("ends on one of the two lists that two admins send at once", async () => {
    await Promise.all([
      change(reader, { role: "reader", projectIds: [shop] }).expect(200),
      change(reader, { role: "reader", projectIds: [secret] }).expect(200),
    ]);
    expect(await seenBy({ Cookie: reader.cookie })).toHaveLength(1);
  });

  it("leaves every project to the admin who hands the role over", async () => {
    await api().post(`/people/${developer.id}/hand-over`).set("Cookie", admin.cookie).expect(200);
    expect(await seenBy({ Cookie: admin.cookie })).toEqual(["secret", "shop"]);
    expect(await seenBy({ Cookie: developer.cookie })).toEqual(["secret", "shop"]);
  });

  it("forgets a project that is deleted, and an account that is removed", async () => {
    await assign(developer.id, shop, secret);
    await db.delete(projectsTable).where(eq(projectsTable.id, shop));
    expect(await seenBy({ Cookie: developer.cookie })).toEqual(["secret"]);
    await api().delete(`/people/${developer.id}`).set("Cookie", admin.cookie).expect(204);
    expect(await db.select().from(projectMembersTable)).toEqual([]);
  });
});

describe("the invitations and their projects", () => {
  async function invite(body: object) {
    const response = await api()
      .post("/invitations")
      .set("Cookie", admin.cookie)
      .send(body)
      .expect(201);
    return response.body as { id: string; token: string; projectIds: string[] };
  }
  const waiting = async (on = app) =>
    (await request(on.getHttpServer()).get("/invitations").set("Cookie", admin.cookie).expect(200))
      .body.invitations;

  it("assigns the account it makes to its projects", async () => {
    const { token } = await invite({ role: "developer", projectIds: [shop, shop] });
    const joined = await api()
      .post("/session/invitations")
      .send({ token, ...NEW })
      .expect(201);
    expect(await seenBy({ Cookie: cookieOf(joined) })).toEqual(["shop"]);
    expect(await db.select().from(invitationProjectsTable)).toEqual([]);
  });

  it("assigns an account made with GitHub too", async () => {
    const { token } = await invite({ role: "reader", projectIds: [secret] });
    const trip = await api().get(`/session/github/start?intent=invite&token=${token}`).expect(302);
    const state = new URL(trip.headers.location!).searchParams.get("state")!;
    await api()
      .get(`/session/github/callback?code=ada&state=${state}`)
      .set("Cookie", cookieOf(trip))
      .expect("location", "/?github=signed-in");
    const [ada] = await db
      .select()
      .from(accountsTable)
      .where(eq(accountsTable.email, "ada@github.example"));
    expect(await db.select().from(projectMembersTable)).toMatchObject([
      { accountId: ada!.id, projectId: secret },
    ]);
  });

  it("says of a link that waits its role, its projects, its author, and gives it again", async () => {
    const made = await invite({ role: "reader", projectIds: [shop] });
    expect(await waiting()).toEqual([
      expect.objectContaining({
        id: made.id,
        role: "reader",
        projectIds: [shop],
        createdBy: "admin",
        token: made.token,
      }),
    ]);
  });

  it("tells the page of a link who invites and the first projects, never the whole list", async () => {
    const none = await invite({ role: "admin" });
    await api()
      .get(`/session/invitations/${none.token}`)
      .expect(200, { role: "admin", invitedBy: "admin", projectCount: 0, projectNames: [] });
    const one = await invite({ role: "reader", projectIds: [shop] });
    await api()
      .get(`/session/invitations/${one.token}`)
      .expect(200, { role: "reader", invitedBy: "admin", projectCount: 1, projectNames: ["shop"] });
    // Nine projects: the first three by name and the count, so that the page says "and 6 others".
    const more = await Promise.all(
      ["a", "b", "c", "d", "e", "f", "g"].map((slug) => project(slug)),
    );
    const many = await invite({ role: "developer", projectIds: [shop, secret, ...more] });
    await api()
      .get(`/session/invitations/${many.token}`)
      .expect(200, {
        role: "developer",
        invitedBy: "admin",
        projectCount: 9,
        projectNames: ["a", "b", "c"],
      });
  });

  it("gives the waiting links to the admins alone, and never to a key", async () => {
    await invite({ role: "reader" });
    await api().get("/invitations").set("Cookie", developer.cookie).expect(403);
    await api().get("/invitations").set("Cookie", reader.cookie).expect(403);
    await api()
      .get("/invitations")
      .set(await keyOf(admin.cookie))
      .expect(403);
  });

  it("keeps the token sealed for its invitation: a copy to another row does not open", async () => {
    const one = await invite({ role: "reader" });
    const other = await invite({ role: "admin" });
    const rows = await db.select().from(invitationsTable);
    expect(JSON.stringify(rows)).not.toContain(one.token);
    const sealed = rows.find((row) => row.id === other.id)!.token;
    await db.update(invitationsTable).set({ token: sealed }).where(eq(invitationsTable.id, one.id));
    expect(
      (await waiting()).map(({ id, token }: { id: string; token: string }) => [id, token]),
    ).toEqual([
      [one.id, null],
      [other.id, other.token],
    ]);
  });

  it("lists a link made before the tokens were kept, or with another secret, which still works", async () => {
    const { id, token } = await invite({ role: "reader", projectIds: [shop] });
    const other = await start("cd".repeat(32));
    try {
      expect(await waiting(other)).toMatchObject([{ id, token: null, projectIds: [shop] }]);
    } finally {
      await other.close();
    }
    await db.update(invitationsTable).set({ token: null });
    expect(await waiting()).toMatchObject([{ id, token: null }]);
    await api()
      .post("/session/invitations")
      .send({ token, ...NEW })
      .expect(201);
  });

  it("carries no project for an admin, who reaches them all", async () => {
    expect((await invite({ role: "admin", projectIds: [shop] })).projectIds).toEqual([]);
  });

  it("loses a project deleted meanwhile, and still makes the account", async () => {
    const { token } = await invite({ role: "developer", projectIds: [shop, secret] });
    await db.delete(projectsTable).where(eq(projectsTable.id, shop));
    const joined = await api()
      .post("/session/invitations")
      .send({ token, ...NEW })
      .expect(201);
    expect(await seenBy({ Cookie: cookieOf(joined) })).toEqual(["secret"]);
  });

  it("makes the account while one of its projects is being deleted", async () => {
    const { token } = await invite({ role: "developer", projectIds: [shop, secret] });
    const waiting = async () =>
      (
        await db.execute<{ n: number }>(
          sql`select count(*)::int as n from pg_stat_activity
              where datname = current_database() and wait_event_type = 'Lock'`,
        )
      ).rows[0]!.n;
    let joining: Promise<request.Response> | undefined;
    await db.transaction(async (tx) => {
      // The deletion holds the project; the invitation waits for it, holding nothing it needs.
      await tx.select().from(projectsTable).where(eq(projectsTable.id, shop)).for("update");
      joining = api()
        .post("/session/invitations")
        .send({ token, ...NEW })
        .then((response) => response);
      await expect.poll(waiting, { timeout: 5000 }).toBe(1);
      await tx.delete(projectsTable).where(eq(projectsTable.id, shop));
    });
    const joined = await joining!;
    expect(joined.status).toBe(201);
    expect(await seenBy({ Cookie: cookieOf(joined) })).toEqual(["secret"]);
  });

  it("refuses a project that is gone, and makes no link", async () => {
    const { body } = await api()
      .post("/invitations")
      .set("Cookie", admin.cookie)
      .send({ role: "reader", projectIds: [MISSING] })
      .expect(404);
    expect(body.problem).toBe("no_such_project");
    expect(await db.select().from(invitationsTable)).toEqual([]);
  });
});

describe("what only an admin does to a project", () => {
  async function environment(slug: string, protectedBranch = false) {
    const [row] = await db
      .insert(environmentsTable)
      .values({ projectId: shop, slug, name: slug, protected: protectedBranch })
      .returning();
    const [web] = await db
      .insert(applicationsTable)
      .values({ projectId: shop, slug: `web-${slug}`, name: `Web ${slug}`, type: "web" })
      .returning();
    await db.insert(deploymentsTable).values({
      projectId: shop,
      environmentId: row!.id,
      applicationId: web!.id,
      url: "https://app.example.com",
    });
    return { id: row!.id, slug, web: web!.id };
  }

  type Environment = Awaited<ReturnType<typeof environment>>;

  /** The environment as its form sends it, `change` over what it has. */
  async function save(who: Person, { id, slug, web }: Environment, change: object = {}) {
    const rows = await db.select().from(applicationsTable);
    return api()
      .put(`/projects/${shop}/environments/${id}`)
      .set("Cookie", who.cookie)
      .send({
        name: slug,
        deployments: rows.map((application) =>
          application.id === web
            ? { application: web, deployed: true, url: "https://app.example.com" }
            : { application: application.id, deployed: false },
        ),
        ...change,
      });
  }

  const elsewhere = ({ web }: Environment) => ({
    deployments: [{ application: web, deployed: true, url: "https://other.example.com" }],
  });

  beforeEach(() => assign(developer.id, shop));

  it("lets an admin alone delete a project", async () => {
    const { body } = await api()
      .delete(`/projects/${shop}`)
      .set("Cookie", developer.cookie)
      .expect(403);
    expect(body.problem).toBe("admin_only");
    expect(await db.select().from(projectsTable)).toHaveLength(2);
  });

  it("lets an admin alone change the address or the key of Production", async () => {
    const production = await environment("production");
    for (const change of [
      elsewhere(production),
      { deployments: [{ application: production.web, deployed: false }] },
      { key: "k".repeat(32) },
    ]) {
      const response = await save(developer, production, change);
      expect([response.status, response.body.problem]).toEqual([403, "admin_only"]);
    }
    expect(await db.select().from(deploymentsTable)).toMatchObject([
      { url: "https://app.example.com" },
    ]);
    expect((await save(admin, production, elsewhere(production))).status).toBe(200);
  });

  it("lets a developer change the rest of Production, and the addresses elsewhere", async () => {
    const production = await environment("production");
    expect((await save(developer, production, { name: "Live" })).status).toBe(200);
    const staging = await environment("staging");
    const moved = await save(developer, staging, {
      deployments: [
        { application: production.web, deployed: false },
        { application: staging.web, deployed: true, url: "https://other.example.com" },
      ],
    });
    expect(moved.status).toBe(200);
  });

  it("lets an admin alone take the protection of an environment away", async () => {
    const staging = await environment("staging", true);
    const refused = await save(developer, staging, { protected: false });
    expect([refused.status, refused.body.problem]).toEqual([403, "admin_only"]);
    expect((await save(developer, staging, { protected: true })).status).toBe(200);
    expect((await save(admin, staging, { protected: false })).status).toBe(200);
    expect((await save(developer, staging, { protected: true })).status).toBe(200);
  });

  it("lets an admin alone change the branch a protected environment holds", async () => {
    const staging = await environment("staging", true);
    for (const branch of ["elsewhere", "dev"]) {
      const refused = await save(developer, staging, { branch });
      expect([refused.status, refused.body.problem]).toEqual([403, "admin_only"]);
    }
    expect((await save(admin, staging, { branch: "elsewhere" })).status).toBe(200);
    expect((await save(developer, staging, { branch: "elsewhere" })).status).toBe(200);
  });

  it("lets an admin alone disconnect an application of Production", async () => {
    const production = await environment("production");
    const refused = await save(developer, production, {
      deployments: [
        {
          application: production.web,
          deployed: true,
          url: "https://app.example.com",
          connected: false,
        },
      ],
    });
    expect([refused.status, refused.body.problem]).toEqual([403, "admin_only"]);
  });

  it("lets an admin alone remove an application that Production deploys", async () => {
    const production = await environment("production");
    const staging = await environment("staging");
    const remove = (who: Person, application: string) =>
      api().delete(`/projects/${shop}/applications/${application}`).set("Cookie", who.cookie);

    const refused = await remove(developer, production.web);
    expect([refused.status, refused.body.problem]).toEqual([403, "admin_only"]);
    expect(await db.select().from(deploymentsTable)).toHaveLength(2);
    expect((await remove(developer, staging.web)).status).toBe(204);
    expect((await remove(admin, production.web)).status).toBe(204);
  });
});
