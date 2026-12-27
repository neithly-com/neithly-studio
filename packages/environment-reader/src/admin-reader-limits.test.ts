import { adminMetaSchema } from "@repo/schemas";
import { describe, expect, it, onTestFinished, vi } from "vitest";

import { AdminReader, META_TTL_MS } from "./admin-reader";

const target = { url: "http://localhost:3000", key: "key" };
const meta = {
  api: "admin",
  version: 1,
  revision: 2,
  features: ["meta"],
  limits: { runs: 100, steps: 2000 },
  now: null,
  app: { id: "boutique-é" },
};

/** A reader whose environment answers `chunks`, as they come. */
function answering(...chunks: Uint8Array[]) {
  return new AdminReader({
    transport: async () =>
      new Response(
        new ReadableStream({
          start(controller) {
            for (const chunk of chunks) controller.enqueue(chunk);
            controller.close();
          },
        }),
      ),
  });
}

describe("what an environment may answer", () => {
  /** A body of exactly `size` bytes of JSON, padded with spaces (the meta holds a 2-byte é). */
  const body = (size: number) =>
    JSON.stringify(meta).padEnd(
      size - new TextEncoder().encode(JSON.stringify(meta)).length + JSON.stringify(meta).length,
      " ",
    );

  it("takes an answer of the size it allows and refuses one byte more", async () => {
    const limit = new TextEncoder().encode(JSON.stringify(meta)).length + 20;
    const encoded = (size: number) => new TextEncoder().encode(body(size));
    await expect(
      answering(encoded(limit)).get(target, "meta", adminMetaSchema, { maxBytes: limit }),
    ).resolves.toMatchObject({ revision: 2 });
    await expect(
      answering(encoded(limit + 1)).get(target, "meta", adminMetaSchema, { maxBytes: limit }),
    ).rejects.toMatchObject({ problem: "incompatible" });
  });

  it("says how long it waited for the body of an action, in the time that action has", async () => {
    const reader = new AdminReader({
      transport: async (_, url) =>
        url.pathname.endsWith("/meta")
          ? Response.json({ ...meta, revision: 31, features: ["explicit", "actions"] })
          : new Response(
              new ReadableStream({
                pull: (controller) => controller.error(new DOMException("", "TimeoutError")),
              }),
            ),
    });

    await expect(
      reader.act(target, "people/actions", { schema: adminMetaSchema, timeoutMs: 30_000 }),
    ).rejects.toThrow("did not answer within 30 s");
  });

  it("refuses by its length alone an answer that says it is too large", async () => {
    const reader = new AdminReader({
      transport: async () => new Response(body(300), { headers: { "content-length": "101" } }),
    });

    await expect(
      reader.get(target, "meta", adminMetaSchema, { maxBytes: 100 }),
    ).rejects.toMatchObject({ problem: "incompatible" });
  });

  it("accepts an answer whose length is exactly the one it allows", async () => {
    const text = body(300);
    const reader = new AdminReader({
      transport: async () => new Response(text, { headers: { "content-length": "300" } }),
    });

    await expect(
      reader.get(target, "meta", adminMetaSchema, { maxBytes: 300 }),
    ).resolves.toMatchObject({ revision: 2 });
  });
});

describe("what it keeps of an environment", () => {
  it("asks the meta once a minute, and again when asked for it fresh", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    onTestFinished(() => {
      vi.useRealTimers();
    });
    let asks = 0;
    const reader = new AdminReader({
      transport: async () => {
        asks += 1;
        return Response.json(meta);
      },
    });

    await reader.meta(target);
    await reader.meta(target);
    expect(asks).toBe(1);
    await reader.meta(target, { fresh: true });
    expect(asks).toBe(2);
    vi.setSystemTime(Date.now() + META_TTL_MS + 1);
    await reader.meta(target);
    expect(asks).toBe(3);
  });

  it("names the dependencies that /health says are down, and no other", async () => {
    const answering503 = (error: unknown) =>
      new AdminReader({
        transport: async () => Response.json({ error }, { status: 503 }),
      });

    expect(
      await answering503({ db: { status: "down" }, cache: { status: "up" } }).dependenciesDown(
        target,
      ),
    ).toEqual(["db"]);
    const well = new AdminReader({ transport: async () => Response.json({}) });
    expect(await well.dependenciesDown(target)).toEqual([]);
  });
});
