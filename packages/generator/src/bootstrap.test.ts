import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { afterAll, describe, expect, it } from "vitest";

import { projectFiles } from "./starter";

/** An API without a database: its bootstrap writes the `.env` files and needs no Docker. */
const files = await projectFiles("Boutique", { pieces: [], apps: [{ id: "api", port: 3000 }] });

const root = mkdtempSync(join(tmpdir(), "neithly-studio-bootstrap-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

const write = (path: string, content: string) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), content);
};

const bootstrap = () =>
  execFileSync(process.execPath, ["scripts/bootstrap.ts"], { cwd: root, stdio: "pipe" });

const valueOf = (app: string, name: string) =>
  new RegExp(`^${name}=(.*)$`, "m").exec(
    readFileSync(join(root, "apps", app, ".env"), "utf8"),
  )?.[1];

describe("pnpm bootstrap of a generated project", () => {
  it("makes the key of each app and the secrets its extensions generate, and keeps them", () => {
    for (const file of files) write(file.path, file.content);
    // A second API, of which the bootstrap reads the `.env.example` only.
    const example = readFileSync(join(root, "apps/api/.env.example"), "utf8");
    for (const app of ["api", "billing"]) {
      write(`apps/${app}/.env.example`, `${example}BASIC_AUTH_SECRET=\nOTHER_SECRET=\n`);
    }
    const env = [
      { name: "BASIC_AUTH_SECRET", secret: true, generate: 32 },
      // Without a length, or with one no manifest may ask: the person's to give.
      { name: "OTHER_SECRET", secret: true },
      { name: "BAD_SECRET", secret: true, generate: -1 },
    ];
    write(
      "neithly-studio.extensions.json",
      JSON.stringify({ version: 1, extensions: { auth: { apps: ["api", "billing"], env } } }),
    );
    // An app whose `.env` was copied by hand, with the key left empty.
    write("apps/billing/.env", "PORT=3001\nAPI_KEY=\n");

    bootstrap();
    const keys = [valueOf("api", "API_KEY"), valueOf("billing", "API_KEY")];
    for (const key of keys) expect(key).toMatch(/^[0-9a-f]{48}$/);
    expect(keys[0]).not.toBe(keys[1]);
    const secret = valueOf("api", "BASIC_AUTH_SECRET");
    expect(secret).toMatch(/^[0-9a-f]{64}$/);
    expect(valueOf("billing", "BASIC_AUTH_SECRET")).toBe(secret);
    expect(valueOf("api", "OTHER_SECRET")).toBe("");
    expect(valueOf("api", "BAD_SECRET")).toBeUndefined();

    bootstrap();
    expect([valueOf("api", "API_KEY"), valueOf("billing", "API_KEY")]).toEqual(keys);
    expect(valueOf("api", "BASIC_AUTH_SECRET")).toBe(secret);
  });

  it("reads the lock of a project made before the rename to Neithly Studio", () => {
    const folder = join(root, "made-before");
    for (const file of files) {
      mkdirSync(dirname(join(folder, file.path)), { recursive: true });
      writeFileSync(join(folder, file.path), file.content);
    }
    const example = join(folder, "apps/api/.env.example");
    writeFileSync(example, `${readFileSync(example, "utf8")}BASIC_AUTH_SECRET=\n`);
    const env = [{ name: "BASIC_AUTH_SECRET", secret: true, generate: 32 }];
    const OLD_lock = "nocode.extensions.json";
    writeFileSync(
      join(folder, OLD_lock),
      JSON.stringify({ version: 1, extensions: { auth: { apps: ["api"], env } } }),
    );

    execFileSync(process.execPath, ["scripts/bootstrap.ts"], { cwd: folder, stdio: "pipe" });

    expect(readFileSync(join(folder, "apps/api/.env"), "utf8")).toMatch(
      /^BASIC_AUTH_SECRET=[0-9a-f]{64}$/m,
    );
  });

  it("says to start Docker, without a stack trace, when it does not answer", async () => {
    const withDatabase = await projectFiles("Boutique", {
      pieces: ["database"],
      apps: [{ id: "api", port: 3000 }],
    });
    const folder = join(root, "no-docker");
    for (const file of withDatabase) {
      mkdirSync(dirname(join(folder, file.path)), { recursive: true });
      writeFileSync(join(folder, file.path), file.content);
    }

    // No PATH, so no `docker` to run.
    const { status, stderr } = spawnSync(process.execPath, ["scripts/bootstrap.ts"], {
      cwd: folder,
      env: { PATH: "" },
      encoding: "utf8",
    });

    expect(status).toBe(1);
    expect(stderr).toBe(
      "Docker does not answer. Start Docker, then run pnpm bootstrap again: it keeps the .env files it wrote.\n",
    );
  });
});
