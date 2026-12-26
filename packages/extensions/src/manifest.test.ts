import { describe, expect, it } from "vitest";

import { type BuildDefinition, buildPlans } from "./build";
import { checkExtension } from "./check";
import { extensionSchema } from "./extension";
import { manifestOf } from "./manifest";

const definition = {
  id: "ada/orders",
  name: "Orders",
  version: "1.2.0",
  description: "Keeps orders.",
  license: "MIT",
  targets: ["nestjs"],
  settings: { key: { type: "secret", env: "ORDERS_KEY", generate: 32 } },
  exclude: ["**/*.test.ts"],
} as BuildDefinition;

const files: Record<string, string> = {
  "README.md": "# Orders\n",
  "src/orders.table.ts": `import { secret, table } from "@neithly/sdk/table";
export const orders = table("orders", {
  id: uuid().primaryKey(),
  // was: oldCode: secret(text()),
  accessCode: secret(text().notNull()),
});
`,
  "src/list.route.ts": `import { route } from "@neithly/sdk";
export default route.get("/orders", { access: "user" }, () => []);
`,
  "src/start.hook.ts": `export default defineHook({ at: "nestjs.imports@1", run: () => [] });\n`,
};

const made = (written?: Record<string, unknown>, over: object = {}, sources = files) => {
  const said = { ...definition, ...over };
  return manifestOf(said, sources, buildPlans(said, sources).plans, written);
};

describe("the manifest made from the code of a module", () => {
  it("is whole with no extension.json, and the tool reads it", () => {
    const manifest = made();
    expect(manifest).toEqual({
      manifest: 2,
      kind: "module",
      id: "ada/orders",
      name: "Orders",
      version: "1.2.0",
      description: "Keeps orders.",
      license: "MIT",
      targets: ["nestjs"],
      settings: { key: { type: "secret", env: "ORDERS_KEY", generate: 32 } },
      secretColumns: { "src/orders.table.ts": ["accessCode"] },
      permissions: {
        tables: ["orders_orders"],
        routes: ["GET /orders"],
        env: ["ORDERS_KEY"],
        hooks: ["nestjs.imports@1"],
      },
      docs: { readme: "README.md" },
      engines: { plan: "1", "neithly-studio": ">=2026.12.26" },
    });
    expect(extensionSchema.safeParse(manifest).success).toBe(true);
  });

  it("keeps what only the manifest says, and drops what the code no longer does", () => {
    const manifest = made({
      homepage: "https://example.com",
      version: "1.0.0",
      permissions: { routes: ["DELETE /orders"], network: ["api.example.com"] },
      engines: { plan: "1", "neithly-studio": ">=2027.03.01" },
    });
    expect(manifest).toMatchObject({
      homepage: "https://example.com",
      version: "1.2.0",
      permissions: { routes: ["GET /orders"], network: ["api.example.com"] },
      // Newer than what the code needs: its author has a reason.
      engines: { "neithly-studio": ">=2027.03.01" },
    });
  });

  it("raises an engine too old for the code", () => {
    const manifest = made({ engines: { "neithly-studio": ">=2026.01.01" } });
    expect(manifest.engines).toMatchObject({ "neithly-studio": ">=2026.12.26" });
  });

  it("takes the hosts from extension.ts", () => {
    const manifest = made(undefined, { permissions: { network: ["api.example.com"] } });
    expect(manifest.permissions).toMatchObject({ network: ["api.example.com"] });
  });

  it("leaves the order its author gave to the same names", () => {
    const sources = {
      ...files,
      "src/add.route.ts": `export default defineRoute({ method: "POST", path: "/orders" });\n`,
    };
    const routes = ["GET /orders", "POST /orders"];
    expect(made(undefined, {}, sources).permissions).toMatchObject({ routes: routes.toReversed() });
    expect(made({ permissions: { routes } }, {}, sources).permissions).toMatchObject({ routes });
  });

  it("gives the same manifest when made twice", () => {
    expect(JSON.stringify(made(made()))).toBe(JSON.stringify(made()));
  });
});

describe("a manifest the code no longer agrees with", () => {
  const check = (manifest: Record<string, unknown>) =>
    checkExtension({ manifest, definition, files, images: {} });

  it("names the field, and says what to run", () => {
    expect(check({ ...made(), version: "1.0.0" })).toContain(
      "extension.json: version is not what extension.ts says: run neithly-studio extension build",
    );
  });

  it("names a secret column it leaves out, which the tool would show", () => {
    const { secretColumns: _left, ...manifest } = made();
    expect(check(manifest)).toContain(
      "extension.json: secretColumns does not name accessCode of src/orders.table.ts: run neithly-studio extension build",
    );
    expect(check(made()).join()).not.toContain("secretColumns");
  });
});
