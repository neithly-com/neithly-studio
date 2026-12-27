import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { run } from "#src/main";

/** An author who writes `ada/reminders` with what `neithly-com/mail` shares (ADR 0109). */
let root: string;
const repository = join(import.meta.dirname, "../../../..");
const compiler = join(repository, "node_modules/@typescript/native");

const put = async (path: string, text: string) => {
  await mkdir(dirname(join(root, path)), { recursive: true });
  await writeFile(join(root, path), text);
};
const read = (path: string) => readFile(join(root, path), "utf8");

const SEND = `import { createTransport } from "nodemailer";
import type { Mail } from "./mail";

/** Sends one mail, and gives its id. */
export async function sendMail(mail: Mail): Promise<string> {
  return createTransport({}).sendMail(mail);
}
`;
const mailFiles = (send = SEND, shared = "sendMail"): Record<string, string> => ({
  "public.ts": `export { ${shared} } from "./src/send";\nexport type { Mail } from "./src/mail";\n`,
  "src/send.ts": send,
  "src/mail.ts": "export type Mail = { to: string; subject: string };\n",
});
const commit = (digit: string) => digit.repeat(40);

/** The marketplace and GitHub, each release of Mail by its commit. */
let releases: {
  version: string;
  commit: string;
  revoked: boolean;
  files: Record<string, string>;
}[];
let asked: string[];
const get = async (url: string) => {
  asked.push(url);
  if (url === "https://registry.test/index.json") {
    return Response.json({
      index: 1,
      extensions: [
        "unreadable",
        {
          id: "neithly-com/mail",
          repository: "neithly-com/extensions",
          path: "modules/mail",
          versions: releases.toReversed(),
        },
      ],
    });
  }
  for (const release of releases) {
    const folder = `https://raw.githubusercontent.com/neithly-com/extensions/${release.commit}/modules/mail/`;
    const text = url.startsWith(folder) ? release.files[url.slice(folder.length)] : undefined;
    if (text !== undefined) return new Response(text);
  }
  return new Response("404", { status: 404 });
};
const offline = () => Promise.reject(new Error("no network"));

const extension = async (args: string[], reach: typeof get = get) => {
  let text = "";
  const io = { out: (said: string) => (text += said), err: (said: string) => (text += said) };
  const env = { MARKETPLACE_URL: "https://registry.test/index.json" };
  const code = await run(["extension", ...args], env, io, { get: reach });
  return { code, text };
};
const add = (...args: string[]) => extension(["add", ...args, "--root", root]);
const typecheck = () =>
  promisify(execFile)(process.execPath, [join(compiler, "bin/tsc"), "-p", root]).then(
    () => "",
    (error: { stdout: string }) => error.stdout,
  );

const CODE = `import { optional } from "@neithly-com/sdk";
import { sendMail, type Mail } from "#extensions/neithly-com/mail";

const mail: Mail = { to: "a@example.com", subject: "Hello" };
export const remind = (): Promise<string> => sendMail(mail);
`;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "neithly-studio-shared-"));
  releases = [
    { version: "1.2.0", commit: commit("a"), revoked: false, files: mailFiles() },
    { version: "1.3.0-beta.1", commit: commit("b"), revoked: true, files: {} },
  ];
  asked = [];
  await extension(["init", root, "--id", "ada/reminders", "--model", "nodes"]);
  await put("src/remind.ts", CODE);
  await mkdir(join(root, "node_modules/@neithly-com"), { recursive: true });
  await symlink(compiler, join(root, "node_modules/typescript"));
  await symlink(
    join(repository, "packages/extension-sdk"),
    join(root, "node_modules/@neithly-com/sdk"),
  );
  for (const name of ["zod", "vitest", "@types"]) {
    await symlink(
      join(import.meta.dirname, "../../node_modules", name),
      join(root, "node_modules", name),
    );
  }
});
afterEach(() => rm(root, { recursive: true, force: true }));

describe("neithly-studio extension add", () => {
  it("brings the types and the comments of what another shares, which the editor reads", async () => {
    expect(await typecheck()).toContain("#extensions/neithly-com/mail");

    expect(await add("neithly-com/mail")).toEqual({
      code: 0,
      text: `Brought neithly-com/mail 1.2.0: sendMail, Mail
Import from "#extensions/neithly-com/mail", then run neithly-studio extension build.
`,
    });
    const types = await read(".neithly/types/neithly-com/mail/src/send.d.ts");
    expect(types).toContain("/** Sends one mail, and gives its id. */");
    expect(types).toContain("sendMail(mail: Mail): Promise<string>");
    expect(await read(".neithly/.gitignore")).toBe("*\n");
    expect(await typecheck()).toBe("");
    await put("src/remind.ts", CODE.replace("subject:", "title:"));
    expect(await typecheck()).toContain("'title' does not exist in type 'Mail'");
  });

  it("brings a file whose types have no name, or that does not compile", async () => {
    releases[0]!.files["src/send.ts"] =
      `import { route } from "@repo/extension-sdk";\n${SEND}export const inside = route;\n`;
    expect((await add("neithly-com/mail")).code).toBe(0);
    expect(await read(".neithly/types/neithly-com/mail/src/send.ts")).toContain(
      `from "@neithly-com/sdk"`,
    );
    releases[0]!.files["public.ts"] += `export { route as inside } from "@neithly-com/sdk";
import { route } from "@neithly-com/sdk";
export const again = route;
`;
    await add("neithly-com/mail");
    await put("src/remind.ts", CODE.replace("subject:", "title:"));
    expect(await typecheck()).toContain("'title' does not exist in type 'Mail'");
  });

  it("types what an optional one gives", async () => {
    await add("neithly-com/mail");
    const code = (call: string) =>
      `import { optional } from "@neithly-com/sdk";\n\nconst mail = optional("#extensions/neithly-com/mail");\nexport const id = ${call}({ to: "a", subject: "b" });\n`;
    await put("src/remind.ts", code("mail?.sendMail"));
    expect(await typecheck()).toBe("");
    await put("src/remind.ts", code("mail.sendMail"));
    expect(await typecheck()).toContain("'mail' is possibly 'undefined'");
  });

  it("notes the version, and brings the same one back without a name", async () => {
    await add("neithly-com/mail");
    await extension(["build", root]);
    expect(JSON.parse(await read("extension.json"))).toMatchObject({
      requires: [{ extension: "neithly-com/mail", range: "^1.2.0" }],
    });
    releases.push({ version: "1.4.0", commit: commit("c"), revoked: false, files: mailFiles() });
    await rm(join(root, ".neithly"), { recursive: true });

    expect((await add()).text).toContain("Brought neithly-com/mail 1.2.0");
    expect((await add("neithly-com/mail")).text).toContain("Brought neithly-com/mail 1.4.0");
    await extension(["build", root]);
    expect(JSON.parse(await read("extension.json")).requires).toEqual([
      { extension: "neithly-com/mail", range: "^1.4.0" },
    ]);
    // Said once in the author's own files.
    expect((await read("neithly.d.ts")).match(/<reference/g)).toHaveLength(1);
  });

  it("brings one from a folder before it is published", async () => {
    const from = join(root, "../", `${root.split("/").at(-1)}-mail`);
    try {
      for (const [path, text] of Object.entries(mailFiles())) {
        await mkdir(dirname(join(from, path)), { recursive: true });
        await writeFile(join(from, path), text);
      }
      await writeFile(join(from, "extension.json"), `{"id":"neithly-com/mail","version":"0.1.0"}`);
      expect((await add("neithly-com/mail", "--from", from)).text).toContain("mail 0.1.0");
      expect(asked).toEqual([]);
      expect((await add("ada/other", "--from", from)).text).toContain("is not ada/other");
      expect((await add("--from", from)).code).toBe(2);
    } finally {
      await rm(from, { recursive: true, force: true });
    }
  });

  it.each([
    ["a name that is none", ["mail"], "mail is not owner/name"],
    ["one the marketplace does not list", ["ada/none"], "ada/none is not in the marketplace"],
  ])("refuses %s", async (_, args, said) => {
    expect(await add(...args)).toEqual({ code: 2, text: expect.stringContaining(said) });
  });

  it("refuses an extension that shares nothing, and leaves nothing behind", async () => {
    releases[0]!.files = { "src/a.ts": "export const a = 1;" };
    expect(await add("neithly-com/mail")).toEqual({
      code: 2,
      text: "neithly-com/mail 1.2.0 shares nothing: it has no public.ts\n",
    });
    await expect(read(".neithly/extensions.d.ts")).rejects.toThrow("ENOENT");
  });

  it("never reads outside the folder of the extension", async () => {
    releases[0]!.files["public.ts"] = `export * from "../secret";\nexport const a = 1;\n`;
    await add("neithly-com/mail");
    expect(asked.filter((url) => url.includes("secret"))).toEqual([]);
  });

  it("says what is missing: the network, or the packages of the author", async () => {
    const failed = await extension(["add", "neithly-com/mail", "--root", root], offline);
    expect(failed).toEqual({ code: 2, text: "The marketplace cannot be read: no network\n" });
    await rm(join(root, "node_modules/typescript"));
    expect((await add("neithly-com/mail")).text).toContain("run npm install there first");
  });
});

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
