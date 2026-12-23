import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { appEnv } from "#src/env";
import { CLOSE } from "#src/language-servers/language-server";
import { WorkspacesService } from "#src/workspaces.service";

// The language server a guest's kind brings (ADR 0032), as Pyright for FastAPI: started from the
// folder of its application once its checks built it, its virtual environment first on the PATH.

let root: string;
let service: WorkspacesService;
let id: string;

/** What the server says as it starts: where it runs, and its PATH. */
const SAYS =
  "process.stdout.write(JSON.stringify({ cwd: process.cwd(), path: process.env.PATH, venv: process.env.VIRTUAL_ENV }))";

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "guest-lsp-"));
  const extension = join(root, "extensions", "snake");
  await mkdir(extension, { recursive: true });
  await writeFile(
    join(extension, "extension.json"),
    JSON.stringify({
      id: "snake",
      name: "Snake",
      version: "1.0.0",
      type: "app-kind",
      appKind: {
        family: "api",
        language: "python",
        capabilities: ["admin"],
        run: { built: ".venv/pyvenv.cfg", start: ["python", "-m", "app"] },
        toolchain: [
          {
            name: "pybase",
            version: "1.0.0",
            downloads: {
              [`${process.platform}-${process.arch}`]: {
                url: "https://example.invalid/pybase.tar.gz",
                sha256: "0".repeat(64),
                bin: "bin",
              },
            },
          },
        ],
        languageServer: { command: ["node", "-e", SAYS], languageId: "python", extensions: ["py"] },
      },
    }),
  );
  // As the API installs one: where it came from beside it.
  await writeFile(
    join(extension, ".source.json"),
    JSON.stringify({
      kind: "github",
      repository: "someone/extensions",
      folder: "snake",
      ref: "v1.0.0",
      commit: "a".repeat(40),
      installedAt: "2026-12-20T00:00:00.000Z",
    }),
  );
  // The tool is there already, as a past install left it: nothing is downloaded.
  const tool = join(root, "toolchains", "pybase", `1.0.0-${process.platform}-${process.arch}`);
  await mkdir(join(tool, "bin"), { recursive: true });
  await writeFile(join(tool, ".installed"), "pybase 1.0.0\n");
  service = new WorkspacesService(
    appEnv({
      WORKSPACES_DIR: join(root, "workspaces"),
      EXTENSIONS_DIR: join(root, "extensions"),
      TOOLCHAINS_DIR: join(root, "toolchains"),
      ISOLATE: "off",
    }),
  );
  id = randomUUID();
  await service.create(id, { defaultBranch: "main" });
  const apps = join(root, "workspaces", id, "work", "main", "apps");
  for (const [folder, kind] of [
    ["py", "snake"],
    ["unbuilt", "snake"],
    ["api", "nestjs"],
  ] as const) {
    await mkdir(join(apps, folder), { recursive: true });
    await writeFile(
      join(apps, folder, "package.json"),
      JSON.stringify({ name: folder, "neithly-studio": { kind } }),
    );
  }
  await mkdir(join(apps, "py", ".venv"), { recursive: true });
  await writeFile(join(apps, "py", ".venv", "pyvenv.cfg"), "home = /usr/bin\n");
});

afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

describe("the language server of a guest", () => {
  // Pyright asks the first python of the PATH for its packages: the tool's own has none of the
  // application's, so the virtual environment comes before the tools (bug 672).
  it("starts in the folder of its application, its virtual environment first on the PATH, before its tools", async () => {
    const { server, folder } = await service.startLanguageServer(id, "main", "py");
    let output = "";
    server.stdout!.on("data", (chunk: Buffer) => (output += chunk.toString()));
    await new Promise((resolve) => server.once("exit", resolve));

    const said = JSON.parse(output) as { cwd: string; path: string; venv: string };
    const app = join(folder, "apps", "py");
    expect(said.cwd).toBe(app);
    expect(said.path.split(delimiter)[0]).toBe(join(app, ".venv", "bin"));
    expect(said.path.split(delimiter)[1]).toContain(join("toolchains", "pybase"));
    expect(said.venv).toBe(join(app, ".venv"));
  });

  it("waits for the checks that build its application", async () => {
    await expect(service.startLanguageServer(id, "main", "unbuilt")).rejects.toMatchObject({
      code: CLOSE.notInstalled,
      reason: "not_installed",
    });
  });

  it("is none for an application whose kind brings none, or a folder that is not there", async () => {
    for (const app of ["api", "nowhere"]) {
      await expect(service.startLanguageServer(id, "main", app)).rejects.toMatchObject({
        code: CLOSE.notFound,
        reason: "no_language_server",
      });
    }
  });

  it("refuses a name that is not a folder of apps/", async () => {
    for (const app of ["..", "../py", ".venv", "a/b", ""]) {
      await expect(service.startLanguageServer(id, "main", app)).rejects.toMatchObject({
        code: CLOSE.invalid,
      });
    }
  });
});
