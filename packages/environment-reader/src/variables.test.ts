import { describe, expect, it } from "vitest";

import { AdminReader, type AdminTarget } from "./admin-reader";
import { checkVariables, declaredVariables, expectedVariables, moduleKeyRoutes } from "./variables";

describe("declaredVariables", () => {
  it("keeps the names with a value, once, in the order of the file", () => {
    const example = [
      "# A comment: NOT_A_VARIABLE=1",
      "PORT=3000",
      "",
      "DATABASE_URL=postgres://app:app@localhost:5432/app",
      "export STRIPE_KEY=sk_test_x",
      "PORT=4000",
    ].join("\n");

    expect(declaredVariables(example)).toEqual(["PORT", "DATABASE_URL", "STRIPE_KEY"]);
  });

  it("leaves out the optional ones: a line with no value, or only spaces after the sign", () => {
    expect(declaredVariables("ADMIN_API_KEY=\nAPPS_SECRET=   \r\nLOG_LEVEL=info\r\n")).toEqual([
      "LOG_LEVEL",
    ]);
  });

  it("skips what is no variable: no sign, no name, a name a shell would refuse", () => {
    expect(declaredVariables("JUST TEXT\n=value\nA-B=1\n1A=1\nA B=1\nOK_1=1")).toEqual(["OK_1"]);
  });

  it("keeps a value that holds a sign, a hash or quotes, and never returns a value", () => {
    const names = declaredVariables('URL=https://a.example/?q=1#frag\nSECRET="hush"');

    expect(names).toEqual(["URL", "SECRET"]);
    expect(JSON.stringify(names)).not.toContain("hush");
  });
});

const target: AdminTarget = { url: "http://localhost:3000", key: "key" };

/** An app of `features` whose variables route answers as `variables` says, and records its asks. */
function app(features: string[], variables: (names: string[]) => Response) {
  const asked: URL[] = [];
  const reader = new AdminReader({
    transport: async (_target, url) => {
      asked.push(url);
      if (url.pathname.endsWith("/meta")) {
        return Response.json({
          api: "admin",
          version: 1,
          revision: 21,
          features,
          limits: { runs: 100, steps: 2000 },
          now: null,
        });
      }
      return variables(url.searchParams.get("names")?.split(",") ?? []);
    },
  });
  return { reader, asked };
}

describe("checkVariables", () => {
  it("lists the missing ones and asks nothing of the values", async () => {
    const { reader, asked } = app(["meta", "variables", "explicit"], (names) =>
      Response.json({ missing: names.filter((name) => name.startsWith("MISSING")) }),
    );

    const check = await checkVariables(reader, target, ["DATABASE_URL", "MISSING_A", "MISSING_B"]);

    expect(check).toEqual({ state: "checked", declared: 3, missing: ["MISSING_A", "MISSING_B"] });
    expect(asked.at(-1)?.searchParams.get("names")).toBe("DATABASE_URL,MISSING_A,MISSING_B");
  });

  it("asks nothing of an application that declares nothing", async () => {
    const { reader, asked } = app(["meta", "variables"], () => Response.json({ missing: [] }));

    expect(await checkVariables(reader, target, [])).toEqual({
      state: "checked",
      declared: 0,
      missing: [],
    });
    expect(asked).toEqual([]);
  });

  it("cuts a long list in several questions", async () => {
    const names = Array.from({ length: 450 }, (_, index) => `VAR_${index}`);
    const { reader, asked } = app(["meta", "variables"], (asking) =>
      Response.json({ missing: asking.slice(0, 1) }),
    );

    const check = await checkVariables(reader, target, names);

    expect(asked.filter((url) => url.pathname.endsWith("/variables"))).toHaveLength(3);
    expect(check).toMatchObject({
      state: "checked",
      declared: 450,
      missing: ["VAR_0", "VAR_200", "VAR_400"],
    });
  });

  it("tells an app that is too old apart from one with nothing missing", async () => {
    const { reader } = app(["meta"], () => Response.json({ missing: [] }));

    expect(await checkVariables(reader, target, ["A"])).toMatchObject({ state: "outdated" });
  });

  it("tells an environment that refuses, or fails, apart from one with nothing missing", async () => {
    const refusing = app(["meta", "variables"], () => new Response("no", { status: 401 }));
    const failing = app(["meta", "variables"], () => new Response("no", { status: 500 }));

    expect(await checkVariables(refusing.reader, target, ["A"])).toMatchObject({
      state: "refused",
    });
    expect(await checkVariables(failing.reader, target, ["A"])).toMatchObject({ state: "failed" });
  });
});

const lock = JSON.stringify({
  version: 1,
  extensions: {
    "basic-auth": {
      apps: ["api"],
      env: [
        { name: "BASIC_AUTH_SECRET", secret: true },
        { name: "BASIC_AUTH_TOKEN_TTL", secret: false },
      ],
    },
    "github-auth": { apps: ["admin"], env: [{ name: "GITHUB_AUTH_CLIENT_ID", secret: false }] },
  },
});

describe("expectedVariables", () => {
  const example = "BASIC_AUTH_SECRET=\nBASIC_AUTH_TOKEN_TTL=3600\nAPI_KEY=\n";
  const none = { example, lock: null, slug: "api", asksKey: false };

  it("expects the secrets of the modules of the application, though their line is empty", () => {
    expect(expectedVariables({ ...none, lock })).toEqual(["BASIC_AUTH_SECRET"]);
  });

  // The value the install wrote is the default of the module: without it, the module still works.
  it("leaves out a variable of a module that has a default", () => {
    expect(expectedVariables({ ...none, lock })).not.toContain("BASIC_AUTH_TOKEN_TTL");
  });

  it("expects a variable of a module written with no default, only for its applications", () => {
    const input = { ...none, lock, example: "GITHUB_AUTH_CLIENT_ID=\n" };

    expect(expectedVariables({ ...input, slug: "admin" })).toEqual(["GITHUB_AUTH_CLIENT_ID"]);
    expect(expectedVariables(input)).not.toContain("GITHUB_AUTH_CLIENT_ID");
  });

  it("expects a variable whose value was typed over its default, or that had none (#1177)", () => {
    const recorded = JSON.stringify({
      version: 1,
      extensions: {
        demo: {
          apps: ["api"],
          env: [
            { name: "TTL", secret: false, default: "3600" },
            { name: "CLIENT_ID", secret: false, default: null },
          ],
        },
      },
    });
    const expected = (written: string) =>
      expectedVariables({ ...none, lock: recorded, example: written });

    expect(expected("TTL=3600\nCLIENT_ID=\n")).toEqual(["CLIENT_ID"]);
    expect(expected("TTL=60\nCLIENT_ID=abc\n")).toEqual(["TTL", "CLIENT_ID"]);
  });

  it("expects API_KEY when a route of the application asks the key", () => {
    expect(expectedVariables({ ...none, asksKey: true })).toEqual([
      "BASIC_AUTH_TOKEN_TTL",
      "API_KEY",
    ]);
  });

  it("reads the example alone when the file of the modules is absent or unreadable", () => {
    expect(expectedVariables(none)).toEqual(["BASIC_AUTH_TOKEN_TTL"]);
    expect(expectedVariables({ ...none, lock: "{" })).toEqual(["BASIC_AUTH_TOKEN_TTL"]);
  });
});

describe("moduleKeyRoutes", () => {
  const route = { method: "GET", path: "/a", file: "src/a.route.ts" };
  const locked = (overrides: object) =>
    JSON.stringify({
      version: 1,
      extensions: { demo: { apps: ["api"], env: [], routes: [route], overrides } },
    });

  it("leaves to read the files of the routes of the modules of the application", () => {
    expect(moduleKeyRoutes(locked({}), "api")).toEqual({
      forced: false,
      files: ["packages/demo/src/a.route.ts"],
    });
    expect(moduleKeyRoutes(locked({}), "admin")).toEqual({ forced: false, files: [] });
  });

  it("takes the access the person gave a route over that of its file", () => {
    expect(moduleKeyRoutes(locked({ "GET /a": { access: "key" } }), "api")).toEqual({
      forced: true,
      files: [],
    });
    expect(moduleKeyRoutes(locked({ "GET /a": { access: "public" } }), "api")).toEqual({
      forced: false,
      files: [],
    });
  });
});
