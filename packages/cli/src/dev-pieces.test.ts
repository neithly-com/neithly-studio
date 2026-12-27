import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { checkExtensionFully } from "#src/check-extension";
import { startDev } from "#src/dev";
import { devAssets } from "#src/dev-assets";
import { queueOf } from "#src/dev-pieces";
import type { Command } from "#src/dev-process";
import { initExtension } from "#src/init";

const ended: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  await Promise.all(ended.splice(0).map((end) => end()));
});

const EVENT = `import { event } from "@neithly-com/sdk";
import { z } from "zod";

export default event("Order placed", { email: z.string() });
`;

const WORKFLOW = `import { workflow } from "@neithly-com/sdk";

export default workflow("Count", { every: "hour" }, async () => undefined);
`;
/** Where the extension's folder keeps the project of `dev`. */
const projectOf = (folder: string) => join(folder, ".neithly-studio/dev-project");

/** An extension of the commands, with an event, which the workflow engine sends. */
async function extension({ sends = true } = {}) {
  const parent = await mkdtemp(join(tmpdir(), "pieces-"));
  ended.push(() => rm(parent, { recursive: true, force: true }));
  const folder = join(parent, "my-extension");
  await initExtension(folder, "ada/my-extension", "nodes");
  if (sends) await sendAnEvent(folder);
  return folder;
}

async function sendAnEvent(folder: string) {
  await mkdir(join(folder, "src"), { recursive: true });
  await writeFile(join(folder, "src/order-placed.event.ts"), EVENT);
}

function inputOf(folder: string) {
  const commands: string[] = [];
  const err: string[] = [];
  const command: Command = async (program, args) => {
    commands.push(`${program} ${args.join(" ")}`);
    return { ok: true, output: "" };
  };
  const input = {
    folder,
    with: [],
    settings: [],
    port: 3000,
    assets: devAssets(),
    command,
    out: () => {},
    err: (text: string) => void err.push(text),
    database: async () => ({ port: 1, url: () => "postgres://x", stop: async () => {} }),
  };
  return { input, commands, err };
}

describe("the test project of an extension that sends an event", () => {
  it("is made with the workflow engine and its database", async () => {
    const { input, commands, err } = inputOf(await extension());
    const dev = await startDev(input);
    expect(err).toEqual([]);
    const file = (path: string) => readFile(join(dev!.project, path), "utf8");
    expect(await file("packages/workflow/package.json")).toContain("@repo/workflow");
    expect(await file("neithly-studio.extensions.json")).toContain("order-placed");
    expect(commands.filter((line) => line.includes("drizzle-kit/bin.cjs push"))).toHaveLength(1);
  }, 30_000);

  it("is built by the check, which starts no engine", async () => {
    const { input, commands, err } = inputOf(await extension());
    expect(await checkExtensionFully({ ...input, level: "build" })).toBe(0);
    expect(err).toEqual([]);
    expect(commands.some((line) => line.startsWith("pnpm turbo run lint typecheck build"))).toBe(
      true,
    );
  }, 30_000);

  it("is asked for again when it was made before the event", async () => {
    const folder = await extension({ sends: false });
    const { input, err } = inputOf(folder);
    const dev = await startDev(input);
    await sendAnEvent(folder);
    expect(await dev!.refresh()).toBe(false);
    expect(err.join("")).toMatch(/made before this extension had an event or a workflow: delete/);
    await expect(startDev(input)).rejects.toThrow(/made before this extension had an event/);
  }, 30_000);

  it("is made again by the check, whose project is not the author's to delete", async () => {
    const folder = await extension({ sends: false });
    const { input, err } = inputOf(folder);
    expect(await checkExtensionFully({ ...input, level: "build" })).toBe(0);
    await sendAnEvent(folder);
    expect(await checkExtensionFully({ ...input, level: "build" })).toBe(0);
    expect(err).toEqual([]);
  }, 30_000);

  it("keeps its database and its Valkey once the extension sends no event", async () => {
    const folder = await extension();
    const { input } = inputOf(folder);
    await startDev(input);
    await rm(join(folder, "src/order-placed.event.ts"));
    const { input: later, commands } = inputOf(folder);
    expect(await startDev(later)).toBeDefined();
    expect(commands.some((line) => line.includes("drizzle-kit/bin.cjs push"))).toBe(true);
    const env = { VALKEY_URL: "redis://127.0.0.1:1" };
    expect(await queueOf(folder, projectOf(folder), later, env)).toHaveProperty("problem");
  }, 30_000);
});

describe("the Valkey of the engine", () => {
  const given = { with: [], settings: [] };

  it("is not asked for with no event nor workflow", async () => {
    const folder = await extension({ sends: false });
    expect(
      await queueOf(folder, projectOf(folder), given, { VALKEY_URL: "redis://127.0.0.1:1" }),
    ).toEqual({
      env: {},
    });
  });

  it("is said missing, with how to start one, and never the password of its address", async () => {
    const env = { VALKEY_URL: "redis://:hidden@127.0.0.1:1" };
    const folder = await extension();
    const queue = await queueOf(folder, projectOf(folder), given, env);
    expect(queue).toEqual({ problem: expect.stringMatching(/none answers at 127\.0\.0\.1:1\./) });
    expect(JSON.stringify(queue)).not.toContain("hidden");
  });

  it("is asked for by a workflow alone too", async () => {
    const folder = await extension({ sends: false });
    await mkdir(join(folder, "src"), { recursive: true });
    await writeFile(join(folder, "src/count.workflow.ts"), WORKFLOW);
    const env = { VALKEY_URL: "redis://127.0.0.1:1" };
    expect(await queueOf(folder, projectOf(folder), given, env)).toHaveProperty("problem");
  });

  it("is given to the API, under keys of its own", async () => {
    const server = createServer();
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    ended.push(() => new Promise((resolve) => server.close(resolve)));
    const address = server.address();
    if (address === null || typeof address === "string") throw new Error("no port");
    const url = `redis://127.0.0.1:${address.port}/0`;
    const folder = await extension();
    expect(await queueOf(folder, projectOf(folder), given, { VALKEY_URL: url })).toEqual({
      env: {
        VALKEY_URL: url,
        VALKEY_PREFIX: expect.stringMatching(/^extension-dev-[0-9a-f]{12}$/),
      },
    });
  });
});
