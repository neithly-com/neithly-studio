import type { INestApplication } from "@nestjs/common";
import {
  accountsTable,
  apiKeysTable,
  type Db,
  githubIdentitiesTable,
  invitationsTable,
  passkeysTable,
  sessionsTable,
} from "@repo/db";
import { eq, sql } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { GithubClient, GithubFailed, type GithubIdentity } from "#src/accounts/github-client";
import { PasskeyDevice } from "#src/accounts/passkey-device";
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

/** GitHub, as the tests of the sign-in with it have it: who the next code is worth. */
const github = {
  on: true,
  codes: new Map<string, GithubIdentity | "fails">(),
  enabled: () => github.on,
  authorizeUrl: (redirectUri: string, state: string) =>
    `https://github.com/login/oauth/authorize?state=${state}&redirect_uri=${encodeURIComponent(redirectUri)}`,
  async identityOf(code: string) {
    const who = github.codes.get(code);
    if (!who || who === "fails") throw new GithubFailed("GitHub did not answer");
    return who;
  },
};

beforeAll(async () => {
  app = await startApp({
    sessions: "real",
    override: (builder) => builder.overrideProvider(GithubClient).useValue(github),
  });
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
    // Six scrypt hashes (2^17, 8, 1 each): more than the 5 s of a test on a loaded runner.
  }, 30_000);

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

describe("the passkeys", () => {
  const PASSWORD = "correct horse";
  const HOST = "localhost";
  const ORIGIN = `http://${HOST}`;

  /** A request as the browser at the address of the tool sends it. */
  const asBrowser = (test: request.Test, cookie?: string) => {
    test.set("Host", HOST).set("Origin", ORIGIN);
    return cookie ? test.set("Cookie", cookie) : test;
  };

  async function signedIn(role: string) {
    await db
      .insert(accountsTable)
      .values({
        email: `${role}@example.com`,
        name: role,
        passwordHash: await hashPassword(PASSWORD),
        role,
      })
      .onConflictDoNothing();
    const response = await api()
      .post("/session")
      .send({ email: `${role}@example.com`, password: PASSWORD })
      .expect(201);
    return String(response.headers["set-cookie"]![0]).split(";")[0]!;
  }

  /** A passkey made by a device, for the account of `cookie`. */
  async function makePasskey(cookie: string, device = new PasskeyDevice(), name = "My phone") {
    const { body } = await asBrowser(api().post("/account/passkeys/options"), cookie).expect(200);
    const { body: made } = await asBrowser(api().post("/account/passkeys"), cookie)
      .send({ challengeId: body.challengeId, name, response: device.create(body.options, ORIGIN) })
      .expect(201);
    return { device, passkey: made as { id: string; name: string } };
  }

  /** The answer of a device to a request to sign in. */
  async function signInWith(status: number, device: PasskeyDevice, counter?: number) {
    const { body } = await asBrowser(api().post("/session/passkeys/options")).expect(200);
    return asBrowser(api().post("/session/passkeys"))
      .send({ challengeId: body.challengeId, response: device.get(body.options, ORIGIN, counter) })
      .expect(status);
  }

  let admin: string;

  beforeEach(async () => {
    await db.delete(accountsTable);
    admin = await signedIn("admin");
  });

  it("makes a passkey, lists it without its key, and signs in with it", async () => {
    const { device, passkey } = await makePasskey(admin);
    expect(passkey).toMatchObject({ name: "My phone" });

    const { body } = await asBrowser(api().get("/account/passkeys"), admin).expect(200);
    expect(body).toEqual({
      passkeys: [
        { id: passkey.id, name: "My phone", createdAt: expect.any(String), lastUsedAt: null },
      ],
    });

    const answer = await signInWith(201, device);
    expect(answer.body).toMatchObject({ email: "admin@example.com", role: "admin" });
    const cookie = cookieOf(answer);
    expect(cookie).toContain(`${SESSION_COOKIE}=`);
    await api()
      .get("/session")
      .set("Cookie", cookie)
      .expect(200)
      .expect(({ body: state }) => {
        expect(state.account).toMatchObject({ email: "admin@example.com" });
      });
    const [row] = await db.select().from(passkeysTable);
    expect(row).toMatchObject({ counter: 1 });
    expect(row?.lastUsedAt).not.toBeNull();
  });

  it("keeps no private key and no raw key in what it says", async () => {
    await makePasskey(admin);
    const { text } = await asBrowser(api().get("/account/passkeys"), admin).expect(200);
    expect(text).not.toMatch(/publicKey|credentialId|counter/);
  });

  it("lets a reader make and remove their own", async () => {
    const reader = await signedIn("reader");
    const { passkey } = await makePasskey(reader);
    await asBrowser(api().delete(`/account/passkeys/${passkey.id}`), reader).expect(204);
  });

  it("serves a challenge once: a recorded answer replays nothing", async () => {
    const device = new PasskeyDevice();
    const { body } = await asBrowser(api().post("/account/passkeys/options"), admin).expect(200);
    const sent = {
      challengeId: body.challengeId,
      name: "Phone",
      response: device.create(body.options, ORIGIN),
    };
    await asBrowser(api().post("/account/passkeys"), admin).send(sent).expect(201);
    await asBrowser(api().post("/account/passkeys"), admin).send(sent).expect(400);

    const options = await asBrowser(api().post("/session/passkeys/options")).expect(200);
    const answer = {
      challengeId: options.body.challengeId,
      response: device.get(options.body.options, ORIGIN),
    };
    await asBrowser(api().post("/session/passkeys")).send(answer).expect(201);
    await asBrowser(api().post("/session/passkeys")).send(answer).expect(401);
  });

  it("refuses a challenge made for another account", async () => {
    const developer = await signedIn("developer");
    const device = new PasskeyDevice();
    const { body } = await asBrowser(api().post("/account/passkeys/options"), admin).expect(200);
    await asBrowser(api().post("/account/passkeys"), developer)
      .send({
        challengeId: body.challengeId,
        name: "Phone",
        response: device.create(body.options, ORIGIN),
      })
      .expect(400);
  });

  it("refuses a request from a page that is not the tool's", async () => {
    await api()
      .post("/session/passkeys/options")
      .set("Host", HOST)
      .set("Origin", "http://look-alike.example")
      .expect(403); // Nest's CSRF protection answers first
    await api()
      .post("/account/passkeys/options")
      .set("Host", HOST)
      .set("Cookie", admin)
      .expect(400);
  });

  it("makes a passkey for a page over https that the proxy hands over as http", async () => {
    // A tunnel or a load balancer ends TLS: Caddy sees http, the browser's origin is https (R6).
    const HTTPS = `https://${HOST}`;
    const device = new PasskeyDevice();
    const { body } = await api()
      .post("/account/passkeys/options")
      .set("Host", HOST)
      .set("Origin", HTTPS)
      .set("Cookie", admin)
      .expect(200);
    await api()
      .post("/account/passkeys")
      .set("Host", HOST)
      .set("Origin", HTTPS)
      .set("Cookie", admin)
      .send({
        challengeId: body.challengeId,
        name: "Phone",
        response: device.create(body.options, HTTPS),
      })
      .expect(201);
  });

  it("says why it refuses a page that is not the tool's, with a code the console translates", async () => {
    const refused = await api()
      .post("/account/passkeys/options")
      .set("Host", HOST)
      .set("Cookie", admin)
      .expect(400);
    expect(refused.body).toMatchObject({ problem: "origin_mismatch", statusCode: 400 });
  });

  it("refuses a passkey made for another address", async () => {
    const device = new PasskeyDevice();
    const { body } = await asBrowser(api().post("/account/passkeys/options"), admin).expect(200);
    await asBrowser(api().post("/account/passkeys"), admin)
      .send({
        challengeId: body.challengeId,
        name: "Phone",
        response: device.create(body.options, "http://look-alike.example"),
      })
      .expect(400);
    expect(await db.select().from(passkeysTable)).toEqual([]);
  });

  it("refuses an answer whose counter goes back, as a copied key", async () => {
    const { device } = await makePasskey(admin);
    await signInWith(201, device, 5);
    const refused = await signInWith(401, device, 3);
    expect(refused.headers["set-cookie"]).toBeUndefined();
  });

  it("says a passkey it does not know as it says a wrong password", async () => {
    const stranger = new PasskeyDevice();
    const answer = await signInWith(401, stranger);
    expect(answer.body).toMatchObject({
      message: "Wrong email or password",
      problem: "wrong_credentials",
    });
    expect(answer.headers["set-cookie"]).toBeUndefined();
  });

  it("refuses an answer that is not signed by the key it knows", async () => {
    const { device } = await makePasskey(admin);
    const forger = new PasskeyDevice();
    Object.defineProperty(forger, "credentialId", { value: device.credentialId });
    const refused = await signInWith(401, forger);
    expect(refused.headers["set-cookie"]).toBeUndefined();
  });

  it("removes a passkey, which then opens nothing; another account's is not found", async () => {
    const developer = await signedIn("developer");
    const { device, passkey } = await makePasskey(admin);
    await asBrowser(api().delete(`/account/passkeys/${passkey.id}`), developer).expect(404);
    await asBrowser(api().delete(`/account/passkeys/${passkey.id}`), admin).expect(204);
    await signInWith(401, device);
  });

  it("does not offer the passkeys an account has already", async () => {
    const { device } = await makePasskey(admin);
    const { body } = await asBrowser(api().post("/account/passkeys/options"), admin).expect(200);
    expect(body.options.excludeCredentials).toEqual([
      expect.objectContaining({ id: device.credentialId.toString("base64url") }),
    ]);
  });

  it("goes with its account", async () => {
    await makePasskey(admin);
    await db.delete(accountsTable);
    expect(await db.select().from(passkeysTable)).toEqual([]);
  });

  it("asks a session to make one", async () => {
    await asBrowser(api().post("/account/passkeys/options")).expect(401);
    await asBrowser(api().get("/account/passkeys")).expect(401);
  });
});

describe("the API keys", () => {
  const PASSWORD = "correct horse";

  async function signedIn(role: string) {
    await db
      .insert(accountsTable)
      .values({
        email: `${role}@example.com`,
        name: role,
        passwordHash: await hashPassword(PASSWORD),
        role,
      })
      .onConflictDoNothing();
    const response = await api()
      .post("/session")
      .send({ email: `${role}@example.com`, password: PASSWORD })
      .expect(201);
    return String(response.headers["set-cookie"]![0]).split(";")[0]!;
  }

  let admin: string;

  beforeEach(async () => {
    await db.delete(accountsTable);
    admin = await signedIn("admin");
  });

  const makeKey = async (cookie: string, body: object = { name: "Assistant" }) =>
    (await api().post("/account/api-keys").set("Cookie", cookie).send(body).expect(201)).body as {
      id: string;
      key: string;
      prefix: string;
      readOnly: boolean;
    };

  it("makes a key, shows its text once, and lists it without it", async () => {
    const made = await makeKey(admin);
    expect(made.key).toMatch(/^nck_[A-Za-z0-9_-]{43}$/);
    expect(made.prefix).toBe(made.key.slice(0, 10));
    const { body } = await api().get("/account/api-keys").set("Cookie", admin).expect(200);
    expect(body.apiKeys).toEqual([
      expect.objectContaining({
        id: made.id,
        name: "Assistant",
        readOnly: false,
        lastUsedAt: null,
      }),
    ]);
    expect(JSON.stringify(body)).not.toContain(made.key);
  });

  it("says who a key is on the session route, as a cookie does", async () => {
    const made = await makeKey(admin, { name: "Reading", readOnly: true });
    const { body } = await api()
      .get("/session")
      .set("Authorization", `Bearer ${made.key}`)
      .expect(200);
    expect(body.account).toMatchObject({ email: "admin@example.com", role: "reader" });
    expect(JSON.stringify(body)).not.toContain("viaKey");
  });

  it("keeps only the hash of the key, which opens nothing", async () => {
    const made = await makeKey(admin);
    const [row] = await db.select().from(apiKeysTable);
    expect(row!.keyHash).toMatch(/^[0-9a-f]{64}$/);
    expect(row!.keyHash).not.toContain(made.key);
    await api().get("/projects").set("Authorization", `Bearer ${row!.keyHash}`).expect(401);
  });

  it("opens the routes with the rights of its account, and dates its use", async () => {
    const made = await makeKey(admin);
    await api().get("/projects").set("Authorization", `Bearer ${made.key}`).expect(200);
    await api().post("/projects").set("Authorization", `Bearer ${made.key}`).send({}).expect(400);
    const { body } = await api().get("/account/api-keys").set("Cookie", admin).expect(200);
    expect(body.apiKeys[0].lastUsedAt).not.toBeNull();
  });

  it("gives a developer's key the developer's rights, not the admin's", async () => {
    const developer = await signedIn("developer");
    const made = await makeKey(developer);
    await api().post("/projects").set("Authorization", `Bearer ${made.key}`).send({}).expect(400);
    await api().get("/people").set("Authorization", `Bearer ${made.key}`).expect(403);
  });

  it("makes a key that only reads, whatever the role of its account", async () => {
    const made = await makeKey(admin, { name: "Reader", readOnly: true });
    await api().get("/projects").set("Authorization", `Bearer ${made.key}`).expect(200);
    await api().post("/projects").set("Authorization", `Bearer ${made.key}`).send({}).expect(403);
  });

  it("never lets a key reach the people, the invitations or the keys", async () => {
    const made = await makeKey(admin);
    const auth = { Authorization: `Bearer ${made.key}` };
    await api().get("/people").set(auth).expect(403);
    await api().post("/invitations").set(auth).send({ role: "reader" }).expect(403);
    await api().get("/account/api-keys").set(auth).expect(403);
    await api().post("/account/api-keys").set(auth).send({ name: "More" }).expect(403);
    await api().delete(`/account/api-keys/${made.id}`).set(auth).expect(403);
  });

  it("stops a revoked key at once, and a key that is not one is a 401", async () => {
    const made = await makeKey(admin);
    await api().delete(`/account/api-keys/${made.id}`).set("Cookie", admin).expect(204);
    await api().get("/projects").set("Authorization", `Bearer ${made.key}`).expect(401);
    await api().get("/projects").set("Authorization", "Bearer nck_nothing").expect(401);
    await api().get("/projects").set("Authorization", "Bearer something").expect(401);
  });

  it("does not fall back to the cookie when the key is wrong", async () => {
    await api()
      .get("/projects")
      .set("Cookie", admin)
      .set("Authorization", "Bearer nck_nothing")
      .expect(401);
  });

  it("revokes only the keys of the account that asks", async () => {
    const developer = await signedIn("developer");
    const made = await makeKey(admin);
    await api().delete(`/account/api-keys/${made.id}`).set("Cookie", developer).expect(404);
    await api().delete(`/account/api-keys/${made.id}`).set("Cookie", admin).expect(204);
    await api().delete(`/account/api-keys/${made.id}`).set("Cookie", admin).expect(404);
  });

  it("lets a reader make and list their own keys", async () => {
    const reader = await signedIn("reader");
    await makeKey(reader, { name: "Mine", readOnly: false });
    const { body } = await api().get("/account/api-keys").set("Cookie", reader).expect(200);
    expect(body.apiKeys).toHaveLength(1);
    // Whatever it asks, a reader's key is a reader's.
    const made = (await api().get("/account/api-keys").set("Cookie", reader)).body.apiKeys[0];
    expect(made.name).toBe("Mine");
  });

  it("refuses a name that is empty, and asks a session", async () => {
    await api().post("/account/api-keys").set("Cookie", admin).send({ name: "  " }).expect(400);
    await api().get("/account/api-keys").expect(401);
    await api().post("/account/api-keys").send({ name: "x" }).expect(401);
  });

  it("goes with its account", async () => {
    await makeKey(admin);
    await db.delete(accountsTable);
    expect(await db.select().from(apiKeysTable)).toEqual([]);
  });
});

describe("GitHub", () => {
  const PASSWORD = "correct horse";
  const ADA = { id: 4242, login: "ada-l", name: "Ada L.", email: "ada@github.example" };

  async function signedIn(role: string) {
    await db
      .insert(accountsTable)
      .values({
        email: `${role}@example.com`,
        name: role,
        passwordHash: await hashPassword(PASSWORD),
        role,
      })
      .onConflictDoNothing();
    const response = await api()
      .post("/session")
      .send({ email: `${role}@example.com`, password: PASSWORD })
      .expect(201);
    return String(response.headers["set-cookie"]![0]).split(";")[0]!;
  }

  /** The trip to GitHub, started: the state it holds and the cookie that keeps it. */
  async function start(intent: string, cookie?: string, token?: string) {
    const query = token ? `intent=${intent}&token=${token}` : `intent=${intent}`;
    const test = api().get(`/session/github/start?${query}`).set("Host", "localhost");
    const response = await (cookie ? test.set("Cookie", cookie) : test).expect(302);
    const location = String(response.headers.location);
    return {
      location,
      state: location.includes("github.com")
        ? new URL(location).searchParams.get("state")!
        : undefined,
      cookie: (response.headers["set-cookie"]?.[0] ?? "").split(";")[0] ?? "",
    };
  }

  /** The browser back from GitHub with a code, with the cookie it kept (or another). */
  function back(code: string, state: string | undefined, cookie: string) {
    return api()
      .get(`/session/github/callback?code=${code}&state=${state ?? ""}`)
      .set("Host", "localhost")
      .set("Cookie", cookie)
      .expect(302);
  }

  const sessionOf = (response: request.Response) =>
    ([response.headers["set-cookie"] ?? []].flat() as string[])
      .find((one) => one.startsWith(`${SESSION_COOKIE}=`) && !one.startsWith(`${SESSION_COOKIE}=;`))
      ?.split(";")[0];

  /** Links GitHub as `ada` to the account of `cookie`. */
  async function link(cookie: string, code = "ada") {
    github.codes.set(code, ADA);
    const trip = await start("link", cookie);
    await back(code, trip.state, `${cookie}; ${trip.cookie}`).expect(
      "location",
      "/settings?github=linked",
    );
  }

  beforeEach(async () => {
    await db.delete(accountsTable);
    github.on = true;
    github.codes.clear();
  });

  it("says whether it is offered", async () => {
    await api().get("/session/github").expect(200, { enabled: true });
    github.on = false;
    await api().get("/session/github").expect(200, { enabled: false });
    const trip = await start("signin");
    expect(trip.location).toBe("/?github=refused");
  });

  it("sends to GitHub with a state, and its redirect address under /api", async () => {
    const trip = await start("signin");
    const url = new URL(trip.location);
    expect(url.origin + url.pathname).toBe("https://github.com/login/oauth/authorize");
    expect(url.searchParams.get("redirect_uri")).toBe(
      "http://localhost/api/session/github/callback",
    );
    expect(trip.cookie).toBe(`nocode_github=${trip.state}`);
  });

  it("links an account from its owner's session, then signs it in", async () => {
    const admin = await signedIn("admin");
    await link(admin);
    await api().get("/account/github").set("Cookie", admin).expect(200, { login: "ada-l" });

    github.codes.set("again", { ...ADA, login: "ada-renamed" });
    const trip = await start("signin");
    const end = await back("again", trip.state, trip.cookie).expect(
      "location",
      "/?github=signed-in",
    );
    const cookie = sessionOf(end);
    expect(cookie).toBeDefined();
    const state = await api().get("/session").set("Cookie", cookie!).expect(200);
    expect(state.body.account).toMatchObject({ email: "admin@example.com" });
    const [row] = await db.select().from(githubIdentitiesTable);
    expect(row).toMatchObject({ githubId: 4242, login: "ada-renamed" });
  });

  it("does not sign in a GitHub account nobody linked, and makes no account", async () => {
    github.codes.set("stranger", ADA);
    const trip = await start("signin");
    const end = await back("stranger", trip.state, trip.cookie).expect(
      "location",
      "/?github=unknown",
    );
    expect(sessionOf(end)).toBeUndefined();
    expect(await db.select().from(accountsTable)).toEqual([]);
  });

  it("serves a state once, and only to the browser that started the trip", async () => {
    const admin = await signedIn("admin");
    await link(admin);
    github.codes.set("c", ADA);
    const trip = await start("signin");
    const other = await start("signin");
    // Another browser's cookie, or none: a link followed for someone else signs nobody in.
    const hijacked = await back("c", trip.state, other.cookie).expect(
      "location",
      "/?github=refused",
    );
    expect(sessionOf(hijacked)).toBeUndefined();
    // The state is gone, even for the right browser.
    await back("c", trip.state, trip.cookie).expect("location", "/?github=refused");
    const fresh = await start("signin");
    await back("c", fresh.state, fresh.cookie).expect("location", "/?github=signed-in");
  });

  it("refuses a code GitHub does not honour, and a refusal on its side", async () => {
    github.codes.set("bad", "fails");
    const trip = await start("signin");
    await back("bad", trip.state, trip.cookie).expect("location", "/?github=refused");
    const denied = await start("signin");
    await api()
      .get(`/session/github/callback?error=access_denied&state=${denied.state}`)
      .set("Host", "localhost")
      .set("Cookie", denied.cookie)
      .expect(302)
      .expect("location", "/?github=refused");
  });

  it("links to a session only: without one, the trip does not start", async () => {
    const trip = await start("link");
    expect(trip.location).toBe("/?github=refused");
  });

  it("does not link a GitHub account that another account has", async () => {
    const admin = await signedIn("admin");
    const developer = await signedIn("developer");
    await link(admin);
    github.codes.set("dev", ADA);
    const trip = await start("link", developer);
    await back("dev", trip.state, `${developer}; ${trip.cookie}`).expect(
      "location",
      "/settings?github=taken",
    );
    await api().get("/account/github").set("Cookie", developer).expect(200, { login: null });
  });

  it("makes the account of an invitation accepted with GitHub: no password, its verified address", async () => {
    const admin = await signedIn("admin");
    const created = await api()
      .post("/invitations")
      .set("Cookie", admin)
      .send({ role: "developer" })
      .expect(201);
    const token = created.body.token as string;
    github.codes.set("new", ADA);
    const trip = await start("invite", undefined, token);
    const end = await back("new", trip.state, trip.cookie).expect("location", "/?github=signed-in");
    const cookie = sessionOf(end)!;
    const state = await api().get("/session").set("Cookie", cookie).expect(200);
    expect(state.body.account).toMatchObject({
      email: "ada@github.example",
      name: "Ada L.",
      role: "developer",
    });
    // No password at all: neither the empty one nor any other opens it.
    await api()
      .post("/session")
      .send({ email: "ada@github.example", password: "none" })
      .expect(401);
    // The link is used up.
    const again = await start("invite", undefined, token);
    github.codes.set("late", { ...ADA, id: 1, email: "other@github.example" });
    await back("late", again.state, again.cookie).expect(
      "location",
      `/invitations/${token}?github=gone`,
    );
  });

  it("keeps the invitation when the GitHub account has no verified address, or one an account has", async () => {
    const admin = await signedIn("admin");
    const { body } = await api()
      .post("/invitations")
      .set("Cookie", admin)
      .send({ role: "reader" })
      .expect(201);
    github.codes.set("none", { ...ADA, email: null });
    let trip = await start("invite", undefined, body.token);
    await back("none", trip.state, trip.cookie).expect(
      "location",
      `/invitations/${body.token}?github=no-email`,
    );
    github.codes.set("taken", { ...ADA, email: "ADMIN@example.com".toLowerCase() });
    trip = await start("invite", undefined, body.token);
    await back("taken", trip.state, trip.cookie).expect(
      "location",
      `/invitations/${body.token}?github=email-taken`,
    );
    expect(await db.select().from(invitationsTable)).toHaveLength(1);
  });

  it("unlinks, so that the account no longer signs in with it", async () => {
    const admin = await signedIn("admin");
    await link(admin);
    await api().delete("/account/github").set("Cookie", admin).expect(204);
    await api().get("/account/github").set("Cookie", admin).expect(200, { login: null });
    github.codes.set("c", ADA);
    const trip = await start("signin");
    await back("c", trip.state, trip.cookie).expect("location", "/?github=unknown");
  });

  it("refuses to unlink the account GitHub made, which would lock it out, unless it has a passkey", async () => {
    const admin = await signedIn("admin");
    const { body } = await api()
      .post("/invitations")
      .set("Cookie", admin)
      .send({ role: "reader" })
      .expect(201);
    github.codes.set("new", ADA);
    const trip = await start("invite", undefined, body.token);
    const end = await back("new", trip.state, trip.cookie);
    const cookie = sessionOf(end)!;
    await api().delete("/account/github").set("Cookie", cookie).expect(409);
    await api().get("/account/github").set("Cookie", cookie).expect(200, { login: "ada-l" });

    const [account] = await db
      .select()
      .from(accountsTable)
      .where(eq(accountsTable.email, "ada@github.example"));
    await db.insert(passkeysTable).values({
      accountId: account!.id,
      credentialId: "cred",
      publicKey: "key",
      name: "Phone",
    });
    await api().delete("/account/github").set("Cookie", cookie).expect(204);
  });

  it("asks a session to read or unlink", async () => {
    await api().get("/account/github").expect(401);
    await api().delete("/account/github").expect(401);
  });
});
