import { describe, expect, it, vi } from "vitest";

import { apiFetch } from "#src/api/fetch";
import { getReadSessionQueryKey } from "#src/api/generated/api";
import { createQueryClient } from "#src/query-client";

const retry = createQueryClient().getDefaultOptions().queries!.retry as (
  failureCount: number,
  error: Error,
) => boolean;

function httpError(status: number) {
  return Object.assign(new Error(), { status });
}

describe("query retries", () => {
  it("retries network and server errors up to three times", () => {
    expect(retry(0, new TypeError("Failed to fetch"))).toBe(true);
    expect(retry(2, httpError(503))).toBe(true);
    expect(retry(3, httpError(503))).toBe(false);
  });

  it("does not retry client errors", () => {
    expect(retry(0, httpError(404))).toBe(false);
  });

  it("takes a rejection that is not an error for a failure to retry", () => {
    expect(retry(0, "boom" as unknown as Error)).toBe(true);
    expect(retry(0, undefined as unknown as Error)).toBe(true);
  });
});

describe("a refused call, made through the cache or not", () => {
  it.each([401, 403])("reads the session again after a %i (D2, D3)", async (status) => {
    const client = createQueryClient();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    vi.stubGlobal("fetch", async () => Response.json({}, { status }));
    await expect(
      apiFetch("/api/projects/1/applications", { method: "POST" }),
    ).rejects.toMatchObject({ status });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: getReadSessionQueryKey() });
    vi.unstubAllGlobals();
  });

  it("does not read the session again for the refusal of the session itself", async () => {
    const client = createQueryClient();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    vi.stubGlobal("fetch", async () => Response.json({}, { status: 401 }));
    await expect(apiFetch("/api/session")).rejects.toMatchObject({ status: 401 });
    expect(invalidate).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
