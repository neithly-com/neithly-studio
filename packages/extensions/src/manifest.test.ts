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
  "src/orders.table.ts": `import { secret, table } from "@neithly-com/sdk/table";
export const orders = table("orders", {
  id: uuid().primaryKey(),
  // was: oldCode: secret(text()),
  accessCode: secret(text().notNull()),
});
`,
  "src/list.route.ts": `import { route } from "@neithly-com/sdk";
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

  it("names the events it sends, and asks for the first tool that knows them", () => {
    const paid = `import { event } from "@neithly-com/sdk/node";
export default event("Paid", { id: z.string() });
`;
    const manifest = made(undefined, {}, { ...files, "src/paid.event.ts": paid });
    expect(manifest).toMatchObject({
      permissions: { events: ["paid"] },
      engines: { "neithly-studio": ">=2026.12.27" },
    });
  });

  it("names the services it asks for and answers, and asks for the first tool that has them", () => {
    const keep = `import { files, route } from "@neithly-com/sdk";
export default route.post("/keep", { access: "user" }, () => files.available);
`;
    const send = `import { email } from "@neithly-com/sdk";
export default email.answer({ send: () => {} });
`;
    const sources = { ...files, "src/keep.route.ts": keep, "src/mail.answer.ts": send };
    expect(made(undefined, {}, sources)).toMatchObject({
      permissions: { asks: ["files"], answers: ["email"] },
      engines: { "neithly-studio": ">=2026.12.28" },
    });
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

  const secretsOf = (columns: string, written?: Record<string, unknown>) =>
    made(
      written,
      {},
      {
        ...files,
        "src/orders.table.ts": `import { secret, table } from "@neithly-com/sdk/table";
export const orders = table("orders", {
${columns}
});
`,
      },
    ).secretColumns;

  it("finds a secret column after a string that looks like a comment", () => {
    const all = { "src/orders.table.ts": ["accessCode"] };
    const secret = "accessCode: secret(text()),";
    expect(secretsOf(`  kind: text().default("image/*"),\n  ${secret}\n  /** Its sum. */`)).toEqual(
      all,
    );
    expect(secretsOf(`  link: text().default("https://a.b"), ${secret}`)).toEqual(all);
    expect(secretsOf(`  /* old: secret(text()), */ "accessCode": secret(text()),`)).toEqual(all);
  });

  it("keeps a secret column its author named, as long as the table has it", () => {
    const file = "src/orders.table.ts";
    const written = { secretColumns: { [file]: ["phone", "gone"], "src/gone.table.ts": ["a"] } };
    expect(secretsOf(`  phone: text(),\n  accessCode: secret(text()),`, written)).toEqual({
      [file]: ["phone", "accessCode"],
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

describe("the texts written in the code", () => {
  const labelled = (language?: string) => ({
    ...definition,
    ...(language ? { language } : {}),
    settings: { loud: { type: "boolean", label: { en: "Fort", fr: "Fort" } } },
  });
  const labelsOf = (over: object, locales: Record<string, string>) => {
    const { settings } = made(undefined, over, { ...files, ...locales });
    return (settings as { loud: { label: unknown } }).loud.label;
  };

  it("are translated by locales/, in the settings asked at install", () => {
    const locales = { "locales/fr.json": `{ "Fort": "Bruyant" }` };
    expect(labelsOf(labelled(), locales)).toEqual({ en: "Fort", fr: "Bruyant" });
    expect(labelsOf(labelled("fr"), { "locales/en.json": `{ "Fort": "Loud" }` })).toEqual({
      en: "Loud",
      fr: "Fort",
    });
  });

  it("are translated however long the text of the code is", () => {
    const long = "Long text. ".repeat(30);
    const over = { settings: { loud: { type: "boolean", label: { en: long, fr: long } } } };
    const fr = "Texte long. ".repeat(30);
    expect(labelsOf(over, { "locales/fr.json": JSON.stringify({ [long]: fr }) })).toEqual({
      en: long,
      fr,
    });
  });

  it("leave alone a label that says both languages itself", () => {
    const settings = { loud: { type: "boolean", label: { en: "Loud", fr: "Fort" } } };
    expect(labelsOf({ settings }, { "locales/fr.json": `{ "Loud": "Bruyant" }` })).toEqual({
      en: "Loud",
      fr: "Fort",
    });
  });

  it("refuse a translation of what nothing says any more", () => {
    const said = { ...labelled(), language: "en" } as BuildDefinition;
    const sources = {
      ...files,
      "src/hash.node.ts": `import { node } from "@neithly-com/sdk";\n`,
      "locales/fr.json": `{ "Fort": "Bruyant", "Hash": "Hacher", "Gone": "Parti" }`,
    };
    const manifest = manifestOf(said, sources, buildPlans(said, sources).plans);
    const problems = checkExtension({
      manifest,
      definition: said,
      files: sources,
      images: {},
      texts: ["Hash"],
    });
    expect(problems.filter((each) => each.startsWith("locales/"))).toEqual([
      `locales/fr.json: nothing says "Gone" any more: remove it`,
    ]);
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
