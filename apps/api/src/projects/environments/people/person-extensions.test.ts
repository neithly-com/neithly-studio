import type { NestExpressApplication } from "@nestjs/platform-express";
import { accountsTable, type Db, environmentsTable, projectsTable } from "@repo/db";
import { eq, inArray } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";

import { ProjectAccess } from "#src/accounts/project-access";
import { SecurityLog, type SecurityNote } from "#src/accounts/security-log";
import { SessionReader } from "#src/accounts/signed-in.guard";
import { DB } from "#src/database";
import { AdminClient } from "#src/projects/environments/admin-client";
import {
  DONE,
  EXTENSION,
  fakeProject,
} from "#src/projects/environments/people/person-extensions.fixture";
import { startApp, TEST_ACCOUNT } from "#src/testing";

let app: NestExpressApplication;
let db: Db;
let project: Awaited<ReturnType<typeof fakeProject>>;

beforeAll(async () => {
  project = await fakeProject();
  app = await startApp({
    env: { ENVIRONMENT_KEYS_SECRET: "ab".repeat(32), ENVIRONMENT_ADDRESSES: "any" },
  });
  db = app.get<Db>(DB);
});

afterAll(async () => {
  await app.close();
  project.close();
});

beforeEach(() => {
  project.answer = "done";
  project.sent = [];
});

/** Staging of a new project, which deploys the API of the test: its people, and an action on Léa. */
async function deployed({ isProtected = false } = {}) {
  const http = request(app.getHttpServer());
  const name = `Boutique ${crypto.randomUUID()}`;
  const { body } = await http
    .post("/projects")
    .send({ name, applications: [{ slug: "api", name: "API", type: "api" }] })
    .expect(201);
  onTestFinished(async () => {
    await db.delete(projectsTable).where(eq(projectsTable.id, body.id));
  });
  const environmentId = body.environments.find(
    (environment: { slug: string }) => environment.slug === "staging",
  ).id as string;
  const applicationId = body.applications[0].id as string;
  await http
    .put(`/projects/${body.id}/environments/${environmentId}`)
    .send({
      name: "Staging",
      protected: false,
      key: "k".repeat(40),
      deployments: [{ application: applicationId, deployed: true, url: project.address }],
    })
    .expect(200);
  await db
    .update(environmentsTable)
    .set({ protected: isProtected })
    .where(eq(environmentsTable.id, environmentId));
  const people = `/projects/${body.id}/environments/${environmentId}/people`;
  const asked = {
    id: "lea",
    applicationId,
    extension: "neithly-com--basic-auth",
    action: "access-link",
  };
  return {
    applicationId,
    place: `${name} / Staging`,
    read: (id: string) => http.get(`${people}/extensions`).query({ id }),
    act: (more: object = {}) =>
      http
        .post(`${people}/actions`)
        .set("user-agent", "a-browser")
        .send({ ...asked, ...more }),
  };
}

/** The lines of the activity, whose accounts no request of these tests has in the database. */
function watchLog() {
  const lines = new Map<string, SecurityNote>();
  const log = app.get(SecurityLog);
  const note = vi.spyOn(log, "note").mockImplementation(async (line) => {
    lines.set(`line-${lines.size}`, line);
    return `line-${lines.size - 1}`;
  });
  const takeBack = vi.spyOn(log, "takeBack").mockImplementation(async (ids) => {
    for (const id of ids) lines.delete(id);
  });
  onTestFinished(() => {
    note.mockRestore();
    takeBack.mockRestore();
  });
  return lines;
}

function signedInAs(account: { role?: "developer" | "reader"; viaKey?: true }) {
  const read = vi
    .spyOn(app.get(SessionReader), "read")
    .mockResolvedValue({ ...TEST_ACCOUNT, ...account });
  // Assigned to the project: one who is not gets its 404 (project-access.test.ts).
  const assigned = vi.spyOn(app.get(ProjectAccess), "reaches").mockResolvedValue(true);
  onTestFinished(() => {
    read.mockRestore();
    assigned.mockRestore();
  });
}

describe("what the extensions of an environment know of a person", () => {
  it("is read by anyone who reads the project, in a protected environment too", async () => {
    const { applicationId, read } = await deployed({ isProtected: true });
    signedInAs({ role: "reader" });

    const { body } = await read("lea").expect(200);

    expect(body).toEqual({
      person: { id: "lea", name: "Léa Morel" },
      extensions: [{ ...EXTENSION, applicationId }],
      unanswered: [],
      admins: expect.any(Array),
    });
    await read("nobody").expect(404);
    await read("").expect(400);
  });
});

describe("the admins to ask for an action", () => {
  /** An admin who signs in, one who no longer does, and a developer. */
  async function people() {
    const mark = crypto.randomUUID();
    const rows = [
      { name: `Ada ${mark}`, role: "admin" },
      { name: `Gone ${mark}`, role: "admin", disabledAt: new Date() },
      { name: `Dev ${mark}`, role: "developer" },
    ].map((row) => ({ ...row, email: `${crypto.randomUUID()}@example.com`, passwordHash: "-" }));
    const made = await db.insert(accountsTable).values(rows).returning({ id: accountsTable.id });
    onTestFinished(async () => {
      const ids = made.map(({ id }) => id);
      await db.delete(accountsTable).where(inArray(accountsTable.id, ids));
    });
    return (names: string[]) => names.filter((name) => name.endsWith(mark));
  }

  it("are named to a developer where only they run one", async () => {
    const mine = await people();
    const { read } = await deployed({ isProtected: true });
    signedInAs({ role: "developer" });

    const { body } = await read("lea").expect(200);

    expect(mine(body.admins)).toEqual([expect.stringMatching(/^Ada /)]);
  });

  it.each([
    ["where the developer runs them", "developer", false],
    ["to a reader, who runs none", "reader", true],
  ] as const)("are not named %s", async (_, role, isProtected) => {
    await people();
    const { read } = await deployed({ isProtected });
    signedInAs({ role });

    expect((await read("lea").expect(200)).body.admins).toEqual([]);
  });
});

describe("an action of an extension on a person", () => {
  it("runs once, noted with who, what, for whom and where, never with what it gives to copy", async () => {
    const { act, place } = await deployed({ isProtected: true });
    const lines = watchLog();

    const { body } = await act().expect(200);

    expect(body).toEqual(DONE);
    expect(project.sent).toEqual([
      { id: "lea", extension: "neithly-com--basic-auth", action: "access-link" },
    ]);
    expect([...lines.values()]).toEqual([
      {
        kind: "app_person_action",
        detail: `access-link · neithly-com--basic-auth · lea · ${place}`,
        accountId: TEST_ACCOUNT.id,
        email: TEST_ACCOUNT.email,
        userAgent: "a-browser",
      },
    ]);
  });

  it.each([
    ["a developer", { role: "developer" }, "admin_only"],
    ["the API key of an admin", { viaKey: true }, "api_key_cannot_do_this"],
  ] as const)("is refused to %s in a protected environment, unasked", async (_, who, problem) => {
    const { act } = await deployed({ isProtected: true });
    const lines = watchLog();
    signedInAs(who);

    const { body } = await act().expect(403);

    expect(body.problem).toBe(problem);
    expect(project.sent).toEqual([]);
    expect(lines.size).toBe(0);
  });

  it("is run by a developer elsewhere, with an API key too, and never by a reader", async () => {
    const { act } = await deployed();
    const lines = watchLog();
    signedInAs({ role: "developer" });
    await act().expect(200);
    expect(lines.size).toBe(1);

    signedInAs({ role: "developer", viaKey: true });
    await act().expect(200);

    signedInAs({ role: "reader" });
    await act().expect(403);
    expect(project.sent).toHaveLength(2);
  });

  it("is noted before the code of the extension runs", async () => {
    const { act } = await deployed();
    const lines = watchLog();
    const { reader } = app.get(AdminClient);
    const run = reader.act.bind(reader);
    const before: number[] = [];
    const acting = vi.spyOn(reader, "act").mockImplementation((...asked) => {
      before.push(lines.size);
      return run(...asked);
    });
    onTestFinished(() => acting.mockRestore());

    await act().expect(200);

    expect(before).toEqual([1]);
  });

  it("gives the refusal of the extension with its sentence, and leaves no line", async () => {
    const { act } = await deployed();
    const lines = watchLog();
    project.answer = "refused";

    const { body } = await act().expect(409);

    expect(body.message).toBe("This account is blocked");
    expect(lines.size).toBe(0);
  });

  it("keeps its line when the answer is lost: it may have run", async () => {
    const { act } = await deployed();
    const lines = watchLog();
    project.answer = "lost";

    const { body } = await act().expect(424);

    expect(body.problem).toBe("unreachable");
    expect(project.sent).toHaveLength(1);
    expect(lines.size).toBe(1);
  });

  it.each([{ id: "" }, { action: "" }, { applicationId: "api" }, { copy: "https://elsewhere" }])(
    "refuses %j, unasked",
    async (more) => {
      const { act } = await deployed();
      const lines = watchLog();

      await act(more).expect(400);

      expect(project.sent).toEqual([]);
      expect(lines.size).toBe(0);
    },
  );
});
