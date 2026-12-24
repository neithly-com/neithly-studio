import type { IncomingMessage, ServerResponse } from "node:http";

import { describe, expect, it, vi } from "vitest";

import { docsGuard } from "#src/docs-guard";

const account = { id: "a", role: "admin" } as never;

async function call(url: string, who: unknown) {
  const next = vi.fn();
  const response = { statusCode: 200, end: vi.fn() };
  const guard = docsGuard({ read: async () => who as never });
  guard({ url } as IncomingMessage, response as unknown as ServerResponse, next);
  await new Promise((resolve) => setTimeout(resolve, 0));
  return { next, response };
}

describe("the documentation of the tool's API", () => {
  it.each(["/docs", "/docs-json", "/docs-yaml", "/docs/swagger-ui.css", "/docs?x=1", "/DOCS-JSON"])(
    "is closed to a request with no session, and before the first account: %s",
    async (url) => {
      for (const who of [undefined, "none yet"]) {
        const { next, response } = await call(url, who);
        expect(response.statusCode).toBe(401);
        expect(next).not.toHaveBeenCalled();
      }
    },
  );

  it("opens to a signed in account", async () => {
    const { next } = await call("/docs-json", account);
    expect(next).toHaveBeenCalledOnce();
  });

  it("leaves the other paths to their own routes", async () => {
    const { next } = await call("/documents", undefined);
    expect(next).toHaveBeenCalledOnce();
  });
});
