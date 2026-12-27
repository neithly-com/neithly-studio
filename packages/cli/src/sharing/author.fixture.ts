import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";

import { run } from "#src/main";

/** An author who writes `ada/reminders` with what `neithly-com/mail` shares (ADR 0109). */
export let root: string;
const repository = join(import.meta.dirname, "../../../..");
const compiler = join(repository, "node_modules/@typescript/native");

export const put = async (path: string, text: string) => {
  await mkdir(dirname(join(root, path)), { recursive: true });
  await writeFile(join(root, path), text);
};
export const read = (path: string) => readFile(join(root, path), "utf8");

export const SEND = `import { createTransport } from "nodemailer";
import type { Mail } from "./mail";

/** Sends one mail, and gives its id. */
export async function sendMail(mail: Mail): Promise<string> {
  return createTransport({}).sendMail(mail);
}
`;
export const mailFiles = (send = SEND, shared = "sendMail"): Record<string, string> => ({
  "public.ts": `export { ${shared} } from "./src/send";\nexport type { Mail } from "./src/mail";\n`,
  "src/send.ts": send,
  "src/mail.ts": "export type Mail = { to: string; subject: string };\n",
});
export const commit = (digit: string) => digit.repeat(40);

/** The marketplace and GitHub, each release of Mail by its commit. */
export let releases: {
  version: string;
  commit: string;
  revoked: boolean;
  files: Record<string, string>;
}[];
export let asked: string[];
export const get = async (url: string) => {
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
export const offline = () => Promise.reject(new Error("no network"));

export const extension = async (args: string[], reach: typeof get = get) => {
  let text = "";
  const io = { out: (said: string) => (text += said), err: (said: string) => (text += said) };
  const env = { MARKETPLACE_URL: "https://registry.test/index.json" };
  const code = await run(["extension", ...args], env, io, { get: reach });
  return { code, text };
};
export const add = (...args: string[]) => extension(["add", ...args, "--root", root]);
export const typecheck = () =>
  promisify(execFile)(process.execPath, [join(compiler, "bin/tsc"), "-p", root]).then(
    () => "",
    (error: { stdout: string }) => error.stdout,
  );

export const CODE = `import { optional } from "@neithly-com/sdk";
import { sendMail, type Mail } from "#extensions/neithly-com/mail";

const mail: Mail = { to: "a@example.com", subject: "Hello" };
export const remind = (): Promise<string> => sendMail(mail);
`;

/** A new author, with its dependencies, before each test. */
export async function prepare() {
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
}
export const clean = () => rm(root, { recursive: true, force: true });
