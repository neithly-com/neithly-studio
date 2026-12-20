import { describe, expect, it } from "vitest";

import fastapiExtension from "../extensions/fastapi/extension.json";
import { extensionSchema, withExtensions } from "./extension";
import { APP_KINDS } from "./index";

/** An extension of type app-kind, valid, that the tests change one field of. */
const django = {
  id: "django",
  name: "Django",
  version: "1.0.0",
  type: "app-kind",
  appKind: {
    family: "api",
    language: "python",
    capabilities: ["admin"],
    run: { built: ".venv/pyvenv.cfg", start: ["uv", "run", "python", "manage.py", "runserver"] },
  },
};

describe("an extension", () => {
  it("of type app-kind brings a kind named and labelled as it says, after the built-in ones", () => {
    const { kinds, problems } = withExtensions(APP_KINDS, [{ folder: "django", manifest: django }]);

    expect(problems).toEqual([]);
    expect(kinds.map((kind) => kind.id)).toEqual(["nestjs", "vite", "django"]);
    expect(kinds.at(-1)).toEqual({
      id: "django",
      label: "Django",
      family: "api",
      language: "python",
      capabilities: ["admin"],
      run: django.appKind.run,
    });
  });

  it("that the tool ships with, FastAPI, is valid", () => {
    expect(extensionSchema.safeParse(fastapiExtension).success).toBe(true);
  });

  it("is left out with why when it does not parse, or takes the id of a kind known", () => {
    const { kinds, problems } = withExtensions(APP_KINDS, [
      { folder: "broken", manifest: { ...django, type: "theme" } },
      { folder: "nest", manifest: { ...django, id: "nestjs" } },
      {
        folder: "no-admin",
        manifest: { ...django, appKind: { ...django.appKind, capabilities: [] } },
      },
      { folder: "no-run", manifest: { ...django, appKind: { ...django.appKind, run: undefined } } },
      { folder: "bad-id", manifest: { ...django, id: "Django App" } },
    ]);

    expect(kinds).toEqual(APP_KINDS);
    expect(problems.map((problem) => problem.folder)).toEqual([
      "broken",
      "nest",
      "no-admin",
      "no-run",
      "bad-id",
    ]);
    expect(problems[1]!.problem).toBe("A kind nestjs is known already");
    expect(problems[2]!.problem).toContain("serves the admin API");
  });

  it("of a site needs neither the admin API nor a way to run", () => {
    const astro = {
      ...django,
      id: "astro",
      name: "Astro",
      appKind: { family: "web", language: "typescript", capabilities: [] },
    };
    expect(withExtensions(APP_KINDS, [{ folder: "astro", manifest: astro }]).problems).toEqual([]);
  });
});

describe("the toolchain of an extension", () => {
  const uv = {
    name: "uv",
    version: "0.14.0",
    env: { UV_PYTHON_DOWNLOADS: "never" },
    downloads: {
      "linux-x64": {
        url: "https://github.com/astral-sh/uv/releases/download/0.14.0/uv-x86_64-unknown-linux-gnu.tar.gz",
        sha256: "5ef099434875a9c9178db4c6d058b829f9b0619aaf9258ee38dec848acc216b9",
        bin: "uv-x86_64-unknown-linux-gnu",
      },
    },
  };
  const withTool = (tool: unknown) => ({
    ...django,
    appKind: { ...django.appKind, toolchain: [tool] },
  });

  it("comes with the kind it brings", () => {
    const { kinds } = withExtensions(APP_KINDS, [{ folder: "django", manifest: withTool(uv) }]);
    expect(kinds.at(-1)?.toolchain).toEqual([uv]);
  });

  // What the executor downloads and runs: checked, over https, unpacked where it says.
  it("refuses a download over http, without its SHA-256, or a folder out of its archive", () => {
    const download = uv.downloads["linux-x64"];
    for (const changed of [
      { ...download, url: "http://example.com/uv.tar.gz" },
      { ...download, sha256: "abc" },
      { ...download, bin: "../../bin" },
      { ...download, bin: "/usr/bin" },
    ]) {
      const tool = { ...uv, downloads: { "linux-x64": changed } };
      expect(extensionSchema.safeParse(withTool(tool)).success).toBe(false);
    }
  });

  it("refuses to set the PATH or HOME of the commands", () => {
    for (const name of ["PATH", "HOME"]) {
      expect(extensionSchema.safeParse(withTool({ ...uv, env: { [name]: "/x" } })).success).toBe(
        false,
      );
    }
  });
});

describe("the language server of an extension", () => {
  const server = {
    command: ["pyright-langserver", "--stdio"],
    languageId: "python",
    extensions: ["py"],
  };
  const withServer = (languageServer: unknown) => ({
    ...django,
    appKind: { ...django.appKind, languageServer },
  });

  it("comes with the kind it brings", () => {
    const { kinds } = withExtensions(APP_KINDS, [
      { folder: "django", manifest: withServer(server) },
    ]);
    expect(kinds.at(-1)?.languageServer).toEqual(server);
  });

  it("needs a command, files, and a folder that says it is built", () => {
    for (const manifest of [
      withServer({ ...server, command: [] }),
      withServer({ ...server, extensions: [] }),
      withServer({ ...server, extensions: [".py"] }),
      // A site Dev does not run: nothing says when its folder is built.
      {
        ...django,
        appKind: { family: "web", language: "python", capabilities: [], languageServer: server },
      },
    ]) {
      expect(extensionSchema.safeParse(manifest).success).toBe(false);
    }
  });
});
