import { describe, expect, it } from "vitest";

import { createApi } from "#src/api";

const json = (body: unknown, init: ResponseInit = {}) => {
  const headers = new Headers(init.headers);
  headers.set("content-type", "application/json");
  return new Response(JSON.stringify(body), { ...init, headers });
};

const addressOf = (input: Parameters<typeof fetch>[0]) =>
  typeof input === "string" ? input : input instanceof URL ? input.href : input.url;

function fake(answer: (url: URL, init: RequestInit | undefined, count: number) => Response) {
  const calls: { url: URL; init?: RequestInit }[] = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = new URL(addressOf(input));
    calls.push({ url, init });
    return answer(url, init, calls.length);
  };
  return { calls, fetchImpl };
}

const signedIn = () =>
  json({}, { headers: { "set-cookie": "nocode_session=fresh; Path=/; HttpOnly" } });

describe("the API of an account", () => {
  it("signs in with the e-mail and the password once, then sends the session", async () => {
    const { calls, fetchImpl } = fake((url) =>
      url.pathname === "/session" ? signedIn() : json({ ok: true }),
    );
    const api = createApi({ url: "http://t.test", email: "a@b.test", password: "pw" }, fetchImpl);
    await api.get("/projects");
    await api.get("/projects");
    expect(calls.map((call) => call.url.pathname)).toEqual(["/session", "/projects", "/projects"]);
    expect(JSON.parse(calls[0]!.init?.body as string)).toEqual({
      email: "a@b.test",
      password: "pw",
    });
    expect(new Headers(calls[1]!.init?.headers).get("cookie")).toBe("nocode_session=fresh");
  });

  it("signs in again when the session has ended", async () => {
    let ended = false;
    const { calls, fetchImpl } = fake((url, init) => {
      if (url.pathname === "/session") return signedIn();
      const cookie = new Headers(init?.headers).get("cookie");
      if (cookie === "nocode_session=old" && !ended) {
        ended = true;
        return json({ message: "Sign in first" }, { status: 401 });
      }
      return json({ ok: true });
    });
    const api = createApi(
      { url: "http://t.test", session: "old", email: "a@b.test", password: "pw" },
      fetchImpl,
    );
    expect(await api.get("/projects")).toEqual({ ok: true });
    expect(calls.map((call) => call.url.pathname)).toEqual(["/projects", "/session", "/projects"]);
  });

  it("asks nothing of a tool that has no account yet", async () => {
    const { calls, fetchImpl } = fake(() => json({ projects: [] }));
    const api = createApi({ url: "http://t.test" }, fetchImpl);
    await api.get("/projects");
    expect(calls).toHaveLength(1);
    expect(new Headers(calls[0]!.init?.headers).get("cookie")).toBeNull();
  });

  it("says how to sign in when the tool asks and no credential was given", async () => {
    const { fetchImpl } = fake(() => json({ message: "Sign in first" }, { status: 401 }));
    const api = createApi({ url: "http://t.test" }, fetchImpl);
    await expect(api.get("/projects")).rejects.toThrow(/NOCODE_EMAIL and NOCODE_PASSWORD/);
  });

  it("never quotes the password when the sign in is refused", async () => {
    const { fetchImpl } = fake(() =>
      json({ message: "Wrong e-mail or password" }, { status: 401 }),
    );
    const api = createApi(
      { url: "http://t.test", email: "a@b.test", password: "s3cret-pw" },
      fetchImpl,
    );
    const error = await api.get("/projects").catch((caught: Error) => caught);
    expect((error as Error).message).toContain("Wrong e-mail or password");
    expect((error as Error).message).not.toContain("s3cret-pw");
  });

  it("says the tool does not answer when the connection fails", async () => {
    const api = createApi({ url: "http://t.test/" }, async () => {
      throw new TypeError("fetch failed");
    });
    await expect(api.get("/projects")).rejects.toThrow("The tool does not answer at http://t.test");
  });

  it("joins the query without the values that are not set", async () => {
    const { calls, fetchImpl } = fake(() => json({}));
    await createApi({ url: "http://t.test" }, fetchImpl).get("/x", { a: "1", b: undefined, c: 2 });
    expect(calls[0]!.url.search).toBe("?a=1&c=2");
  });

  it("sends an action once, with its body, and signs in again if the session ended", async () => {
    let ended = false;
    const { calls, fetchImpl } = fake((url, init) => {
      if (url.pathname === "/session") return signedIn();
      if (!ended) {
        ended = true;
        return json({ message: "Sign in first" }, { status: 401 });
      }
      return json({ done: true }, { status: init?.method === "PUT" ? 200 : 201 });
    });
    const api = createApi(
      { url: "http://t.test", session: "old", email: "a@b.test", password: "pw" },
      fetchImpl,
    );
    expect(await api.send("PUT", "/x/enabled", { enabled: true })).toEqual({ done: true });
    expect(calls.map((call) => [call.init?.method, call.url.pathname])).toEqual([
      ["PUT", "/x/enabled"],
      ["POST", "/session"],
      ["PUT", "/x/enabled"],
    ]);
    expect(calls[2]!.init?.body).toBe('{"enabled":true}');
  });
});
