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

describe("the API of an account", () => {
  it("sends the API key as a bearer, never as a cookie", async () => {
    const { calls, fetchImpl } = fake(() => json({ ok: true }));
    const api = createApi({ url: "http://t.test", key: "nck_abc" }, fetchImpl);
    await api.get("/projects");
    await api.get("/projects");
    expect(calls.map((call) => call.url.pathname)).toEqual(["/projects", "/projects"]);
    const headers = new Headers(calls[0]!.init?.headers);
    expect(headers.get("authorization")).toBe("Bearer nck_abc");
    expect(headers.get("cookie")).toBeNull();
  });

  it("asks nothing of a tool that has no account yet", async () => {
    const { calls, fetchImpl } = fake(() => json({ projects: [] }));
    const api = createApi({ url: "http://t.test" }, fetchImpl);
    await api.get("/projects");
    expect(calls).toHaveLength(1);
    expect(new Headers(calls[0]!.init?.headers).get("authorization")).toBeNull();
  });

  it("says how to get a key when the tool asks and none was given", async () => {
    const { fetchImpl } = fake(() => json({ message: "Sign in first" }, { status: 401 }));
    const api = createApi({ url: "http://t.test" }, fetchImpl);
    await expect(api.get("/projects")).rejects.toThrow(/NEITHLY_STUDIO_API_KEY/);
  });

  it("never quotes the key when the tool refuses it", async () => {
    const { fetchImpl } = fake(() => json({ message: "Sign in first" }, { status: 401 }));
    const api = createApi({ url: "http://t.test", key: "nck_s3cret" }, fetchImpl);
    const error = await api.get("/projects").catch((caught: Error) => caught);
    expect((error as Error).message).toContain("wrong or revoked");
    expect((error as Error).message).not.toContain("nck_s3cret");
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

  it("sends an action once, with its body and the key, and does not send it again on a 401", async () => {
    const { calls, fetchImpl } = fake(() => json({ message: "Sign in first" }, { status: 401 }));
    const api = createApi({ url: "http://t.test", key: "nck_abc" }, fetchImpl);
    await expect(api.send("PUT", "/x/enabled", { enabled: true })).rejects.toThrow(
      /NEITHLY_STUDIO_API_KEY/,
    );
    expect(calls).toHaveLength(1);
    const headers = new Headers(calls[0]!.init?.headers);
    expect(headers.get("authorization")).toBe("Bearer nck_abc");
    expect(headers.get("content-type")).toBe("application/json");
    expect(calls[0]!.init?.body).toBe('{"enabled":true}');
  });
});
