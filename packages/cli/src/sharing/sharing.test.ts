import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { dirname, join, relative } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  add,
  asked,
  clean,
  CODE,
  commit,
  extension,
  mailFiles,
  offline,
  prepare,
  put,
  read,
  releases,
  root,
  SEND,
  typecheck,
} from "./author.fixture";

// Each runs the real compiler, up to three times: seconds each on a runner that is shared.
vi.setConfig({ testTimeout: 30_000 });
beforeEach(prepare);
afterEach(clean);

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
    releases[0]!.files = { "extension.json": "{}", "src/a.ts": "export const a = 1;" };
    expect(await add("neithly-com/mail")).toEqual({
      code: 2,
      text: "neithly-com/mail 1.2.0 shares nothing: it has no public.ts\n",
    });
    await expect(read(".neithly/extensions.d.ts")).rejects.toThrow("ENOENT");
  });

  it("never reads outside the folder of the extension", async () => {
    releases[0]!.files["public.ts"] = `export * from "../secret";\nexport const a = 1;\n`;
    expect(await add("neithly-com/mail")).toEqual({
      code: 2,
      text: 'The extension leads to "../secret.ts", which is not a file of its own\n',
    });
    expect(asked.filter((url) => url.includes("secret"))).toEqual([]);
    // On Windows, `\\` goes up a folder too: written, it would replace a file of the author.
    releases[0]!.files["public.ts"] = String.raw`export * from "./..\..\..\..\vitest.config";`;
    expect((await add("neithly-com/mail")).text).toContain("which is not a file of its own");
    expect(asked.filter((url) => url.includes("vitest.config"))).toEqual([]);
  });

  it("writes only in .neithly, whatever a source points at", async () => {
    await put("src/own.ts", "export type Own = { a: 1 };\n");
    // Said with an escape, which the compiler reads and no search of the text finds.
    releases[0]!.files["public.ts"] +=
      String.raw`export type Own = typeof import("\x2e./../../../src/own");` + "\n";
    expect((await add("neithly-com/mail")).code).toBe(0);
    expect(await readdir(join(root, "src"))).not.toContain("own.d.ts");
    expect(await readdir(join(root, ".neithly"))).toEqual([
      ".gitignore",
      "extensions",
      "extensions.d.ts",
      "types",
    ]);
    expect(await read(".neithly/types/neithly-com/mail/src/send.d.ts")).toContain("sendMail");
  });

  it("leaves out a preview, says the version it replaces, and takes a relative folder", async () => {
    await add("neithly-com/mail");
    releases.push({ version: "2.0.0", commit: commit("d"), revoked: false, files: mailFiles() });
    releases.push({ version: "3.0.0-beta.1", commit: commit("e"), revoked: false, files: {} });
    const { text } = await extension([
      "add",
      "neithly-com/mail",
      "--root",
      relative(process.cwd(), root),
    ]);
    expect(text).toContain("Brought neithly-com/mail 2.0.0 in place of 1.2.0: sendMail, Mail\n");
  });

  it("says how to bring again one whose copy cannot be read", async () => {
    await add("neithly-com/mail");
    await put(".neithly/extensions/neithly-com/mail/extension.json", "{");
    expect(await extension(["build", root])).toEqual({
      code: 2,
      text: expect.stringContaining("run neithly-studio extension add neithly-com/mail"),
    });
    expect((await add("neithly-com/mail")).code).toBe(0);
  });

  it("says what is missing: the network, or the packages of the author", async () => {
    const failed = await extension(["add", "neithly-com/mail", "--root", root], offline);
    expect(failed).toEqual({ code: 2, text: "The marketplace cannot be read: no network\n" });
    await rm(join(root, "node_modules/typescript"));
    expect((await add("neithly-com/mail")).text).toContain("run npm install there first");
  });
});
