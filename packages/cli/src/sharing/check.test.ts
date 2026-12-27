import { rm } from "node:fs/promises";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  add,
  clean,
  CODE,
  commit,
  extension,
  get,
  mailFiles,
  offline,
  prepare,
  put,
  releases,
  root,
  SEND,
} from "./author.fixture";

// Each runs the real compiler, up to three times: seconds each on a runner that is shared.
vi.setConfig({ testTimeout: 30_000 });
beforeEach(prepare);
afterEach(clean);

describe("neithly-studio extension check, for what others share", () => {
  const check = async (reach?: typeof get) =>
    (await extension(["check", root, "--level", "files"], reach)).text;
  beforeEach(async () => {
    await add("neithly-com/mail");
    await extension(["build", root]);
  });

  it("passes when nothing moved", async () => {
    expect(await check()).toBe("✓ Level 1, the files: passes\n");
    // In a copy just cloned, the last release is enough.
    await rm(join(root, ".neithly"), { recursive: true });
    expect(await check()).toBe("✓ Level 1, the files: passes\n");
  });

  const publish = (files: Record<string, string>) =>
    releases.push({ version: "1.4.0", commit: commit("c"), revoked: false, files });

  it("names a function that is gone, and one that changed", async () => {
    publish(mailFiles(SEND.replace("sendMail(mail: Mail)", "send(mail: Mail)"), "send"));
    expect(await check()).toContain(
      "✗ src/remind.ts: neithly-com/mail 1.4.0 no longer shares sendMail\n",
    );
    releases.pop();
    publish(mailFiles(SEND.replace("mail: Mail", "mail: Mail, from: string")));
    const said = await check();
    expect(said).toContain(
      "✗ src/remind.ts: sendMail of neithly-com/mail changed between 1.2.0 and 1.4.0: run neithly-studio extension add neithly-com/mail",
    );
    expect(said).not.toContain(": Mail of");
    // Written against the new one, it is no news.
    await add("neithly-com/mail");
    await extension(["build", root]);
    expect(await check()).toBe("✓ Level 1, the files: passes\n");
  });

  it("compares with the version the range starts from in a copy just cloned", async () => {
    publish(mailFiles(SEND.replace("mail: Mail", "mail: Mail, from: string")));
    await rm(join(root, ".neithly"), { recursive: true });
    expect(await check()).toContain(
      "✗ src/remind.ts: sendMail of neithly-com/mail changed between 1.2.0 and 1.4.0",
    );
  });

  it("says what it did not compare when the sources or the index cannot be read", async () => {
    // Its repository is gone, or private: nothing says that the function is.
    publish({});
    const gone = await check();
    expect(gone).not.toContain("no longer shares");
    expect(gone).toMatch(/cannot be read: 404\. neithly-com\/mail 1\.4\.0 is not compared\n/);
    const cut = await check(async (url) => {
      if (url.endsWith("index.json")) return get(url);
      const body = new ReadableStream({ start: (stream) => stream.error(new Error("cut off")) });
      return new Response(body);
    });
    expect(cut).toContain("cut off. neithly-com/mail 1.4.0 is not compared");
    const other = await check(() => Promise.resolve(Response.json({ index: 2 })));
    expect(other).toContain("The marketplace cannot be read: ");
  });

  it("leaves out a release its range does not take", async () => {
    releases.push({ version: "2.0.0", commit: commit("d"), revoked: false, files: {} });
    expect(await check()).toBe("✓ Level 1, the files: passes\n");
  });

  it("names what was never shared, and an extension that is nowhere", async () => {
    await put("src/remind.ts", CODE.replaceAll("sendMail", "inside"));
    expect(await check()).toContain("neithly-com/mail 1.2.0 does not share inside");
    await put("src/remind.ts", `import "#extensions/ada/none";\n`);
    expect(await check()).toContain("✗ src/remind.ts: ada/none is not in the marketplace");
  });

  it("refuses the name of an npm package for an extension, with the right one", async () => {
    await put(
      "src/remind.ts",
      `import { sendMail } from "@neithly-com/mail";\nimport "@nestjs/common";\nimport "@neithly-com/sdk";\n`,
    );
    const lines = (await check()).split("\n").filter((line) => line.includes("is an extension"));
    expect(lines).toEqual([
      '  ✗ src/remind.ts: @neithly-com/mail is an extension: write "#extensions/neithly-com/mail"',
    ]);
  });

  it("goes on without the network, and says what it did not compare", async () => {
    const { code, text } = await extension(["check", root, "--level", "files"], offline);
    expect(code).toBe(0);
    expect(text).toMatch(/\n {2}The marketplace cannot be read: no network\. .* is not compared\n/);
    await rm(join(root, ".neithly"), { recursive: true });
    expect(await check(offline)).toContain("what neithly-com/mail shares is not known");
  });
});
