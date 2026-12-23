import { randomBytes, randomUUID } from "node:crypto";

import { type Browser, type BrowserContext, expect, test } from "@playwright/test";

import { call } from "#fixtures/platform";
import { API_ORIGIN, WEB_ORIGIN } from "#fixtures/servers";
import { E2E_ACCOUNT } from "#fixtures/session";

// Three people in the tool at once (ADR 0039), each in a browser context of their own: the admin
// of the e2e, a developer and a reader who join through a link. The passwords are made here, from
// random bytes, and kept by no one: the accounts go with the test.

interface Person {
  id: string;
  name: string;
  email: string;
  role: "admin" | "developer" | "reader";
}

interface Invitation {
  id: string;
  token: string;
}

const password = () => randomBytes(18).toString("base64url");

/** The names of the two people the test makes, with a mark of this run. */
function names() {
  const mark = randomUUID().slice(0, 8);
  return {
    developer: { name: `Dev ${mark}`, email: `dev-${mark}@example.com` },
    reader: { name: `Read ${mark}`, email: `read-${mark}@example.com` },
  };
}

/** Removes the people the test made, by their email address: an interrupted run left some. */
async function forget(emails: string[]) {
  const { people } = await call<{ people: Person[] }>("GET", "/people");
  for (const person of people.filter(({ email }) => emails.includes(email))) {
    await call("DELETE", `/people/${person.id}`);
  }
}

/** A context of its own, signed in with `cookie` (`name=value`), as a person's browser is. */
async function sessionContext(browser: Browser, cookie: string): Promise<BrowserContext> {
  const at = cookie.indexOf("=");
  return browser.newContext({
    baseURL: WEB_ORIGIN,
    storageState: {
      cookies: [
        {
          name: cookie.slice(0, at),
          value: cookie.slice(at + 1),
          domain: "127.0.0.1",
          path: "/",
          expires: Math.floor(Date.now() / 1000) + 3600,
          httpOnly: true,
          secure: false,
          sameSite: "Lax",
        },
      ],
      origins: [],
    },
  });
}

/** The cookie of a person's session, as the API set it. */
function cookieOf(response: Response) {
  const cookie = response.headers.getSetCookie()[0]?.split(";")[0];
  if (!cookie) throw new Error(`The API set no session: ${response.status}`);
  return cookie;
}

async function ask(cookie: string, method: string, path: string, body?: unknown) {
  return fetch(`${API_ORIGIN}${path}`, {
    method,
    headers: {
      cookie,
      ...(body === undefined ? {} : { "content-type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

test("an admin invites a developer and a reader by a link each; the three work at once, each with their role", async ({
  browser,
  page,
}) => {
  // Three contexts, two pages signed in and a removal: more than the 30 s of a page test.
  test.setTimeout(90_000);
  const who = names();
  await forget([who.developer.email, who.reader.email]);
  const contexts: BrowserContext[] = [];
  try {
    // The links, made by the admin: each works once. The developer's gives one project (ADR 0066).
    const all = await call<{ projects: { id: string }[] }>("GET", "/projects");
    const [given, other] = all.projects;
    const developerLink = await call<Invitation>("POST", "/invitations", {
      role: "developer",
      projectIds: [given!.id],
    });
    const readerLink = await call<Invitation>("POST", "/invitations", { role: "reader" });

    // The developer joins through the screen of the link, in a browser that has no session.
    const developerPassword = password();
    const developerContext = await browser.newContext({ baseURL: WEB_ORIGIN });
    contexts.push(developerContext);
    const developerPage = await developerContext.newPage();
    await developerPage.goto(`/invitations/${developerLink.token}`);
    // The page says who invites and to which project, never a long list.
    await expect(
      developerPage.getByText(/invites you to join the project “.+” as Developer\./),
    ).toBeVisible();
    await developerPage.getByLabel("Name").fill(who.developer.name);
    await developerPage.getByLabel("Email address").fill(who.developer.email);
    await developerPage.getByLabel("Password").fill(developerPassword);
    await developerPage.getByRole("button", { name: "Join" }).click();
    await expect(developerPage.getByRole("button", { name: who.developer.name })).toBeVisible();
    // A developer builds, but has no say over the people.
    await expect(developerPage.getByRole("link", { name: "Administration" })).toHaveCount(0);

    // The reader joins through the API, with a cookie their own context then uses.
    const readerPassword = password();
    const accepted = await fetch(`${API_ORIGIN}/session/invitations`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        token: readerLink.token,
        name: who.reader.name,
        email: who.reader.email,
        password: readerPassword,
      }),
    });
    expect(accepted.status).toBe(201);
    const readerCookie = cookieOf(accepted);

    // A link works once.
    const again = await fetch(`${API_ORIGIN}/session/invitations`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        token: readerLink.token,
        name: "Someone else",
        email: `other-${randomUUID().slice(0, 8)}@example.com`,
        password: password(),
      }),
    });
    expect(again.status).toBe(404);

    // The developer's cookie, read back from their context for the calls outside the page.
    const developerCookie = (await developerContext.cookies())
      .map(({ name, value }) => `${name}=${value}`)
      .join("; ");
    const readerContext = await sessionContext(browser, readerCookie);
    contexts.push(readerContext);
    const readerPage = await readerContext.newPage();

    // The three at once, on the home page.
    await Promise.all([page.goto("/"), developerPage.goto("/"), readerPage.goto("/")]);
    await expect(page.getByRole("link", { name: "Administration" })).toBeVisible();
    await expect(readerPage.getByRole("button", { name: who.reader.name })).toBeVisible();
    await expect(readerPage.getByRole("link", { name: "Administration" })).toHaveCount(0);

    // Each sees their projects, and only the admin is offered to create one.
    await expect(page.getByRole("link", { name: "New project" })).toBeVisible();
    await expect(readerPage.getByRole("heading", { name: "No project yet" })).toBeVisible();
    await expect(developerPage.getByRole("heading", { name: "Projects", level: 1 })).toBeVisible();
    await expect(developerPage.getByRole("link", { name: "New project" })).toHaveCount(0);
    const seen = (await (await ask(developerCookie, "GET", "/projects")).json()) as typeof all;
    expect(seen.projects.map(({ id }) => id)).toEqual([given!.id]);
    expect(other).toBeDefined();
    expect((await ask(developerCookie, "GET", `/projects/${other!.id}/repository`)).status).toBe(
      404,
    );

    // The admin sees the three, with their roles.
    const { people } = await call<{ people: Person[] }>("GET", "/people");
    const byEmail = new Map(people.map((person) => [person.email, person]));
    expect(byEmail.get(E2E_ACCOUNT.email)?.role).toBe("admin");
    expect(byEmail.get(who.developer.email)?.role).toBe("developer");
    expect(byEmail.get(who.reader.email)?.role).toBe("reader");

    // What each may do: everyone reads; a reader writes nothing; the people are the admin's.
    const projects = (cookie: string) => ask(cookie, "GET", "/projects");
    expect((await projects(readerCookie)).status).toBe(200);
    expect((await projects(developerCookie)).status).toBe(200);
    const newProject = { name: "Written by a reader", applications: [] };
    const refused = await ask(readerCookie, "POST", "/projects", newProject);
    expect(refused.status).toBe(403);
    expect(await refused.text()).toContain("A reader may only read");
    expect((await ask(readerCookie, "GET", "/people")).status).toBe(403);
    expect((await ask(developerCookie, "GET", "/people")).status).toBe(403);
    expect((await ask(developerCookie, "POST", "/invitations", { role: "admin" })).status).toBe(
      403,
    );

    // A role changes at once, for the next request of that person, in the session they hold.
    const reader = byEmail.get(who.reader.email)!;
    await call("PATCH", `/people/${reader.id}`, { role: "developer" });
    expect((await ask(readerCookie, "GET", "/projects")).status).toBe(200);
    expect((await ask(readerCookie, "GET", "/people")).status).toBe(403);
    await call("PATCH", `/people/${reader.id}`, { role: "reader" });
    expect((await ask(readerCookie, "POST", "/projects", newProject)).status).toBe(403);

    // Removed, a person is signed out everywhere: their cookie no longer opens anything.
    await call("DELETE", `/people/${reader.id}`);
    expect((await ask(readerCookie, "GET", "/projects")).status).toBe(401);
    await readerPage.reload();
    await expect(readerPage.getByRole("link", { name: "Administration" })).toHaveCount(0);
    await expect(readerPage.getByRole("button", { name: who.reader.name })).toHaveCount(0);
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
    await forget([who.developer.email, who.reader.email]).catch((error: unknown) => {
      console.warn(`The cleanup after the test failed: ${String(error)}`);
    });
  }
});
