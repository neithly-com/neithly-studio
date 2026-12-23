import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { API_ORIGIN } from "#fixtures/servers";

// The account of the e2e (ADR 0039): the global setup makes it the first account of the tool, or
// signs it in if an earlier run made it, then hands its session to the calls of the setup and of
// the tests, and to every page, as the cookie of the browser.

export const E2E_ACCOUNT = {
  name: "E2E",
  email: "e2e@example.com",
  password: "the password of the e2e",
};

/** The variable the setup leaves the session in, which the workers inherit. */
export const SESSION_VARIABLE = "E2E_SESSION";

/** Where the setup writes the cookie of the session, which every page of the tests starts with. */
export const STORAGE_STATE = join(import.meta.dirname, "..", ".auth", "session.json");

/** The cookie the API set, as `name=value`. */
function sessionOf(response: Response) {
  const cookie = response.headers.getSetCookie()[0]?.split(";")[0];
  if (!cookie) throw new Error(`The API set no session: ${response.status}`);
  return cookie;
}

async function post(path: string, body: unknown) {
  return fetch(`${API_ORIGIN}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

/** Signs the account of the e2e in, made first if the tool has none: its cookie, `name=value`. */
export async function openSession() {
  const first = await post("/session/first-account", E2E_ACCOUNT);
  if (first.status === 201) return sessionOf(first);
  if (first.status !== 409) {
    throw new Error(`The first account of the e2e: ${first.status} ${await first.text()}`);
  }
  const signIn = await post("/session", {
    email: E2E_ACCOUNT.email,
    password: E2E_ACCOUNT.password,
  });
  if (signIn.status !== 201) {
    // Another account than the e2e's: a database the tests do not own.
    throw new Error(`The e2e cannot sign in: ${signIn.status} ${await signIn.text()}`);
  }
  return sessionOf(signIn);
}

/** The cookie in the storage state of Playwright, for the host of the servers (any port). */
export function writeStorageState(cookie: string) {
  const at = cookie.indexOf("=");
  mkdirSync(join(STORAGE_STATE, ".."), { recursive: true });
  writeFileSync(
    STORAGE_STATE,
    JSON.stringify({
      cookies: [
        {
          name: cookie.slice(0, at),
          value: cookie.slice(at + 1),
          domain: "127.0.0.1",
          path: "/",
          expires: Math.floor(Date.now() / 1000) + 24 * 60 * 60,
          httpOnly: true,
          secure: false,
          sameSite: "Lax",
        },
      ],
      origins: [],
    }),
  );
}
