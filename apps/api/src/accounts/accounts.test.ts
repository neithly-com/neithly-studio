import type { INestApplication } from "@nestjs/common";
import { accountsTable, type Db, invitationsTable, sessionsTable } from "@repo/db";
import { sql } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { hashPassword } from "#src/accounts/passwords";
import { SESSION_COOKIE } from "#src/accounts/session-cookie";
import { MAX_FAILURES } from "#src/accounts/sign-in-limit";
import { DB } from "#src/database";
import { apiClient, startApp } from "#src/testing";

// The only tests with the real sessions: the others are signed in by `startApp`, so that the
// accounts made here do not close their routes.
let app: INestApplication;
let db: Db;

const FIRST = { email: "Ada@Example.com", name: "Ada", password: "correct horse" };

beforeAll(async () => {
  app = await startApp({ sessions: "real" });
  db = app.get<Db>(DB);
});

beforeEach(async () => {
  await db.delete(accountsTable);
});

afterAll(async () => {
  await db?.delete(accountsTable);
  await app?.close();
});

const api = () => request(app.getHttpServer());

function cookieOf(response: request.Response) {
  const header = [response.headers["set-cookie"] ?? []].flat()[0] ?? "";
  return header.split(";")[0]!;
}

describe("before the first account", () => {
  it("says the tool has no account and asks no session", async () => {
    await api().get("/session").expect(200, { accounts: false, account: null });
    await api().get("/projects").expect(200);
  });

  it("makes the first account an admin, signed in at once", async () => {
    const client = await apiClient(app);
    const { body, headers } = await client.post("/session/first-account").send(FIRST).expect(201);
    expect(body).toMatchObject({ email: "ada@example.com", name: "Ada", role: "admin" });
    expect(headers["set-cookie"]![0]).toMatch(/HttpOnly/);
    expect(headers["set-cookie"]![0]).toMatch(/SameSite=Lax/);
    await client.get("/session").expect(200, { accounts: true, account: body });
    await client.get("/projects").expect(200);
  });

  it("refuses a password shorter than 8 characters, and makes no account", async () => {
    await api()
      .post("/session/first-account")
      .send({ ...FIRST, password: "1234567" })
      .expect(400);
    await api().get("/session").expect(200, { accounts: false, account: null });
  });

  it("makes one first account of two asked at once", async () => {
    const answers = await Promise.all([
      api().post("/session/first-account").send(FIRST),
      api()
        .post("/session/first-account")
        .send({ ...FIRST, email: "grace@example.com" }),
    ]);
    expect(answers.map(({ status }) => status).toSorted((a, b) => a - b)).toEqual([201, 409]);
    expect(await db.select().from(accountsTable)).toHaveLength(1);
  });
});

describe("once there is an account", () => {
  beforeEach(async () => {
    await api().post("/session/first-account").send(FIRST).expect(201);
  });

  it("refuses the routes without a session, but the health and the session", async () => {
    await api().get("/projects").expect(401);
    await api().post("/projects").send({}).expect(401);
    await api().get("/session").expect(200, { accounts: true, account: null });
    await api()
      .get("/health")
      .expect((response) => expect(response.status).not.toBe(401));
  });

  it("refuses a second first account", async () => {
    await api()
      .post("/session/first-account")
      .send({ ...FIRST, email: "mallory@example.com" })
      .expect(409);
  });

  it("signs in whatever the case of the address, and opens the routes", async () => {
    const client = await apiClient(app);
    await client
      .post("/session")
      .send({ email: "ADA@example.COM", password: FIRST.password })
      .expect(201);
    await client.get("/projects").expect(200);
  });

  it("gives one answer to a wrong password and to an unknown address", async () => {
    const wrong = await api()
      .post("/session")
      .send({ email: FIRST.email, password: "wrong password" })
      .expect(401);
    const unknown = await api()
      .post("/session")
      .send({ email: "nobody@example.com", password: FIRST.password })
      .expect(401);
    expect(wrong.body.message).toBe(unknown.body.message);
    expect(wrong.headers["set-cookie"]).toBeUndefined();
  });

  it(`makes an address wait after ${MAX_FAILURES} failed sign-ins, even with the right password`, async () => {
    // An account of its own: the failures stay counted for the other tests of this app.
    const email = "bob@example.com";
    await db
      .insert(accountsTable)
      .values({ email, name: "Bob", passwordHash: await hashPassword("bob's password") });
    for (let i = 0; i < MAX_FAILURES; i++) {
      await api()
        .post("/session")
        .send({ email, password: `wrong ${i}` })
        .expect(401);
    }
    await api().post("/session").send({ email, password: "bob's password" }).expect(429);
  });

  it("closes the session on sign-out, and on the server too", async () => {
    const response = await api()
      .post("/session")
      .send({ email: FIRST.email, password: FIRST.password })
      .expect(201);
    const cookie = cookieOf(response);
    await api().get("/projects").set("Cookie", cookie).expect(200);
    const out = await api().delete("/session").set("Cookie", cookie).expect(204);
    expect(out.headers["set-cookie"]![0]).toMatch(/Max-Age=0/);
    // A copy of the cookie kept before the sign-out opens nothing any more.
    await api().get("/projects").set("Cookie", cookie).expect(401);
  });

  it("keeps only a hash of the token, which opens no session", async () => {
    const response = await api()
      .post("/session")
      .send({ email: FIRST.email, password: FIRST.password })
      .expect(201);
    const token = cookieOf(response).slice(SESSION_COOKIE.length + 1);
    const ids = (await db.select({ id: sessionsTable.id }).from(sessionsTable)).map(({ id }) => id);
    expect(ids).not.toContain(token);
    await api().get("/projects").set("Cookie", `${SESSION_COOKIE}=${ids[0]}`).expect(401);
  });

  it("refuses a session that has ended", async () => {
    const response = await api()
      .post("/session")
      .send({ email: FIRST.email, password: FIRST.password })
      .expect(201);
    await db.update(sessionsTable).set({ expiresAt: sql`now() - interval '1 second'` });
    await api().get("/projects").set("Cookie", cookieOf(response)).expect(401);
  });

  it("sets the cookie Secure behind HTTPS", async () => {
    const { headers } = await api()
      .post("/session")
      .set("X-Forwarded-Proto", "https")
      .send({ email: FIRST.email, password: FIRST.password })
      .expect(201);
    expect(headers["set-cookie"]![0]).toMatch(/; Secure/);
  });
});

// In this file, not another: the accounts are one table of one database, which two files running
// together would empty under each other.
describe("the people and their roles", () => {
  const PASSWORD = "correct horse";

  /** An account of a role, signed in: its cookie. */
  async function signedIn(role: string, email = `${role}@example.com`) {
    await db
      .insert(accountsTable)
      .values({ email, name: role, passwordHash: await hashPassword(PASSWORD), role })
      .onConflictDoNothing();
    const response = await api().post("/session").send({ email, password: PASSWORD }).expect(201);
    return String(response.headers["set-cookie"]![0]).split(";")[0]!;
  }

  let admin: string;
  let developer: string;
  let reader: string;

  beforeEach(async () => {
    await db.delete(accountsTable);
    admin = await signedIn("admin");
    developer = await signedIn("developer");
    reader = await signedIn("reader");
  });

  describe("the roles", () => {
    it("lets a reader read, and refuses it every write", async () => {
      await api().get("/projects").set("Cookie", reader).expect(200);
      await api().post("/projects").set("Cookie", reader).send({}).expect(403);
      await api()
        .delete("/projects/00000000-0000-7000-8000-000000000000")
        .set("Cookie", reader)
        .expect(403);
    });

    it("lets a reader use the routes that only read, though they are POSTs", async () => {
      // Past the guard: the project does not exist, which is its own answer.
      const answer = await api()
        .post("/projects/00000000-0000-7000-8000-000000000000/repository/search")
        .set("Cookie", reader)
        .send({});
      expect(answer.status).not.toBe(403);
    });

    it("lets a developer write, but not manage the people", async () => {
      await api().post("/projects").set("Cookie", developer).send({}).expect(400);
      await api().get("/people").set("Cookie", developer).expect(403);
      await api()
        .post("/invitations")
        .set("Cookie", developer)
        .send({ role: "reader" })
        .expect(403);
    });

    it("lets an admin do all of it", async () => {
      const { body } = await api().get("/people").set("Cookie", admin).expect(200);
      expect(body.people.map(({ role }: { role: string }) => role).toSorted()).toEqual([
        "admin",
        "developer",
        "reader",
      ]);
      expect(JSON.stringify(body)).not.toMatch(/password|hash/i);
    });

    it("reads the role again at each request: a change applies at once", async () => {
      const { body } = await api().get("/people").set("Cookie", admin).expect(200);
      const { id } = body.people.find(({ role }: { role: string }) => role === "developer");
      await api().patch(`/people/${id}`).set("Cookie", admin).send({ role: "reader" }).expect(200);
      await api().post("/projects").set("Cookie", developer).send({}).expect(403);
    });
  });

  describe("changing the people", () => {
    async function idOf(role: string) {
      const { body } = await api().get("/people").set("Cookie", admin).expect(200);
      return body.people.find((person: { role: string }) => person.role === role).id as string;
    }

    it("keeps one admin at least, however it is asked", async () => {
      const only = await idOf("admin");
      await api()
        .patch(`/people/${only}`)
        .set("Cookie", admin)
        .send({ role: "reader" })
        .expect(409);
      await api().delete(`/people/${only}`).set("Cookie", admin).expect(409);
    });

    it("lets an admin go once another is there", async () => {
      const other = await signedIn("admin", "second@example.com");
      const first = await idOf("admin");
      await api().delete(`/people/${first}`).set("Cookie", other).expect(204);
      await api().get("/projects").set("Cookie", admin).expect(401);
    });

    it("signs a person out everywhere when it removes them", async () => {
      await api()
        .delete(`/people/${await idOf("reader")}`)
        .set("Cookie", admin)
        .expect(204);
      await api().get("/projects").set("Cookie", reader).expect(401);
    });

    it("answers 404 for a person that is not there, and 400 for a bad role", async () => {
      const missing = "00000000-0000-7000-8000-000000000000";
      await api()
        .patch(`/people/${missing}`)
        .set("Cookie", admin)
        .send({ role: "reader" })
        .expect(404);
      await api()
        .patch(`/people/${await idOf("reader")}`)
        .set("Cookie", admin)
        .send({ role: "owner" })
        .expect(400);
    });
  });

  describe("the invitations", () => {
    async function invite(role = "developer") {
      const { body } = await api()
        .post("/invitations")
        .set("Cookie", admin)
        .send({ role })
        .expect(201);
      return body as { id: string; token: string; role: string };
    }
    const NEW = { name: "Grace", email: "Grace@Example.com", password: "a new password" };

    it("brings a new account of its role, signed in, and is used up", async () => {
      const { token } = await invite("reader");
      await api().get(`/session/invitations/${token}`).expect(200, { role: "reader" });
      const joined = await api()
        .post("/session/invitations")
        .send({ token, ...NEW })
        .expect(201);
      expect(joined.body).toMatchObject({ email: "grace@example.com", role: "reader" });
      const cookie = String(joined.headers["set-cookie"]![0]).split(";")[0]!;
      await api().get("/projects").set("Cookie", cookie).expect(200);
      await api().post("/projects").set("Cookie", cookie).send({}).expect(403);
      // A second use of the same link: nothing.
      await api().get(`/session/invitations/${token}`).expect(404);
      await api()
        .post("/session/invitations")
        .send({ token, ...NEW, email: "other@example.com" })
        .expect(404);
    });

    it("keeps only the hash of the token, and lists the pending ones without it", async () => {
      const { token, id } = await invite();
      const rows = await db.select().from(invitationsTable);
      expect(JSON.stringify(rows)).not.toContain(token);
      const { body } = await api().get("/invitations").set("Cookie", admin).expect(200);
      expect(body.invitations.map((row: { id: string }) => row.id)).toContain(id);
      expect(JSON.stringify(body)).not.toContain(token);
    });

    it("refuses an invitation that was revoked or has ended", async () => {
      const revoked = await invite();
      await api().delete(`/invitations/${revoked.id}`).set("Cookie", admin).expect(204);
      await api().get(`/session/invitations/${revoked.token}`).expect(404);
      await api().delete(`/invitations/${revoked.id}`).set("Cookie", admin).expect(404);

      const ended = await invite();
      await db.update(invitationsTable).set({ expiresAt: sql`now() - interval '1 second'` });
      await api().get(`/session/invitations/${ended.token}`).expect(404);
      await api()
        .post("/session/invitations")
        .send({ token: ended.token, ...NEW })
        .expect(404);
    });

    it("keeps the invitation when the address is taken", async () => {
      const { token } = await invite();
      await api()
        .post("/session/invitations")
        .send({ token, ...NEW, email: "reader@example.com" })
        .expect(409);
      await api()
        .post("/session/invitations")
        .send({ token, ...NEW })
        .expect(201);
    });

    it("makes one account of a link opened twice at once", async () => {
      const { token } = await invite();
      const answers = await Promise.all([
        api()
          .post("/session/invitations")
          .send({ token, ...NEW }),
        api()
          .post("/session/invitations")
          .send({ token, ...NEW, email: "other@example.com" }),
      ]);
      expect(answers.map(({ status }) => status).toSorted((a, b) => a - b)).toEqual([201, 404]);
    });

    it("refuses a short password and a token that cannot be one", async () => {
      const { token } = await invite();
      await api()
        .post("/session/invitations")
        .send({ token, ...NEW, password: "short" })
        .expect(400);
      await api().get("/session/invitations/abc").expect(400);
    });
  });
});
