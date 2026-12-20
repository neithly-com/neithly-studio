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
