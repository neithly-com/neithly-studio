import type { INestApplication } from "@nestjs/common";
import { accountsTable, type Db, sessionsTable } from "@repo/db";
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
