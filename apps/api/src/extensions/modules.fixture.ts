import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { buildPlans } from "@repo/extensions/build";

// The modules of the tests, as an import leaves them in the folder of an instance.

/** A module of the tool itself, by its id: what it writes besides depends on the project. */
export function officialModule(folder: string, name: string, shipped: string[] = ["src/index.ts"]) {
  mkdirSync(join(folder, "plans"), { recursive: true });
  const files: [path: string, content: string][] = [
    [
      "extension.json",
      JSON.stringify({
        manifest: 2,
        kind: "module",
        id: `neithly-com/${name}`,
        name,
        version: "1.0.0",
        targets: ["nestjs"],
      }),
    ],
    [
      ".source.json",
      JSON.stringify({
        repository: "neithly-com/neithly-studio-extensions",
        folder: name,
        ref: "v1.0.0",
        commit: "e".repeat(40),
        installedAt: "2026-12-20T00:00:00.000Z",
      }),
    ],
    [
      "plans/default.json",
      JSON.stringify({ plan: 1, settings: {}, operations: [{ op: "files", paths: shipped }] }),
    ],
    ...shipped.map((path): [string, string] => [path, '{ "version": 1, "roles": [] }\n']),
  ];
  for (const [path, content] of files) {
    mkdirSync(join(folder, path, ".."), { recursive: true });
    writeFileSync(join(folder, path), content);
  }
}

/** A module `hash` with a node, `hash-text`. */
export function hashModule(folder: string) {
  mkdirSync(join(folder, "plans"), { recursive: true });
  mkdirSync(join(folder, "src"));
  writeFileSync(
    join(folder, "extension.json"),
    JSON.stringify({
      manifest: 2,
      kind: "module",
      id: "alice/hash",
      name: "Hash",
      version: "1.0.0",
      targets: ["nestjs"],
    }),
  );
  writeFileSync(
    join(folder, ".source.json"),
    JSON.stringify({
      repository: "alice/extensions",
      folder: "hash",
      ref: "v1.0.0",
      commit: "d".repeat(40),
      installedAt: "2026-12-20T00:00:00.000Z",
    }),
  );
  writeFileSync(
    join(folder, "src/hash-text.node.ts"),
    'import { z } from "zod";\n\nexport default defineNode({ name: "Hash", input: z.object({ text: z.string() }), run });\n',
  );
  writeFileSync(
    join(folder, "plans/default.json"),
    JSON.stringify({
      plan: 1,
      settings: {},
      operations: [
        { op: "files", paths: ["src/hash-text.node.ts"] },
        { op: "node", file: "src/hash-text.node.ts", category: "text" },
      ],
    }),
  );
}

/** A module that works on the tables of the project (ADR 0100), with a table of its own. */
export function teamsModule(folder: string) {
  const files = {
    "src/people.ts": `import { column, users } from "@neithly-com/sdk/table";
import { boolean, text } from "drizzle-orm/pg-core";

export const people = users.with({
  email: column("E-mail", text(), { unique: true, ignoreCase: true }),
  blocked: column("Blocked account", boolean(), { optional: true }),
});
`,
    "src/groups.type.ts": `import { column, tableType } from "@neithly-com/sdk/table";
import { text } from "drizzle-orm/pg-core";

export const groups = tableType("Groups", { unique: true, columns: { name: column("Name", text()) } });
`,
    "src/members.table.ts": `import { table } from "@neithly-com/sdk/table";

import { groups } from "./groups.type";
import { people } from "./people";

export const members = table("members", {
  person: people.link().primaryKey(),
  group: groups.link().notNull(),
});
`,
  };
  relatedModule(folder, "teams", {
    permissions: { tables: ["teams_members"] },
    engines: { "neithly-studio": ">=2026.12.27" },
  });
  for (const [path, content] of Object.entries(files)) writeFileSync(join(folder, path), content);
  const [built] = buildPlans({ id: "alice/teams", targets: ["nestjs"] }, files).plans;
  if (!built) throw new Error("the module `teams` has no plan");
  writeFileSync(join(folder, "plans/default.json"), JSON.stringify(built.plan));
}

/** A module that asks for services of the project, or answers one (ADR 0104). */
export function servicesModule(
  folder: string,
  id: string,
  { asks = [], answers }: { asks?: string[]; answers?: string },
) {
  relatedModule(folder, id, {
    engines: { "neithly-studio": ">=2026.12.28" },
    permissions: {
      asks,
      answers: answers ? [answers] : [],
      env: answers ? [`${id.toUpperCase()}_HOST`] : [],
    },
  });
  const file = `src/${answers ? `${id}.answer` : id}.ts`;
  writeFileSync(
    join(folder, file),
    answers
      ? `import { ${answers} } from "@neithly-com/sdk";\n\nexport default ${answers}.answer({});\n`
      : `import { ${asks.join(", ")} } from "@neithly-com/sdk";\n\nexport default [${asks.join(", ")}];\n`,
  );
  writeFileSync(
    join(folder, "plans/default.json"),
    JSON.stringify({
      plan: 1,
      settings: {},
      operations: [
        { op: "files", paths: [file] },
        ...asks.map((service) => ({ op: "ask", service })),
        ...(answers
          ? [
              { op: "answer", service: answers, file },
              { op: "env", name: `${id.toUpperCase()}_HOST` },
            ]
          : []),
      ],
    }),
  );
}

/** `payment`, which brings a service (ADR 0110), and `shop`, which asks for it. */
export function broughtServiceModules(folder: string) {
  const modules = {
    payment: {
      "public.ts": `export { default as payment } from "./src/payment.service";\n`,
      "src/payment.service.ts": `import { service } from "@neithly-com/sdk";
import { z } from "zod";

export default service("Payments", { charge: { input: { amount: z.number() }, output: {} } });
`,
    },
    shop: {
      "src/order.ts": `import { payment } from "#extensions/alice/payment";\n\nexport default payment;\n`,
    },
  };
  for (const [id, files] of Object.entries(modules)) {
    relatedModule(join(folder, id), id, {
      engines: { "neithly-studio": ">=2026.12.28" },
      ...(id === "payment"
        ? { permissions: { services: ["payment"] } }
        : { requires: [{ extension: "alice/payment" }] }),
    });
    for (const [path, content] of Object.entries(files)) {
      writeFileSync(join(folder, id, path), content);
    }
    const [built] = buildPlans({ id: `alice/${id}`, targets: ["nestjs"] }, files).plans;
    if (!built) throw new Error(`the module ${id} has no plan`);
    writeFileSync(join(folder, id, "plans/default.json"), JSON.stringify(built.plan));
  }
}

/** A module with the relations given (ADR 0091), and one file when none is given. */
export function relatedModule(
  folder: string,
  id: string,
  relations: Record<string, unknown>,
  version = "1.0.0",
  catalog?: Record<string, string>,
  files: Record<string, string> = { [`src/${id}.ts`]: "export default 1;\n" },
) {
  mkdirSync(join(folder, "plans"), { recursive: true });
  mkdirSync(join(folder, "src"));
  const json = {
    "extension.json": {
      manifest: 2,
      kind: "module",
      id: `alice/${id}`,
      name: id,
      version,
      targets: ["nestjs"],
      ...relations,
    },
    ".source.json": {
      repository: "alice/extensions",
      folder: id,
      ref: "v1.0.0",
      commit: "f".repeat(40),
      installedAt: "2026-12-20T00:00:00.000Z",
    },
    "plans/default.json": {
      plan: 1,
      settings: {},
      operations: [
        { op: "files", paths: Object.keys(files) },
        ...(catalog ? [{ op: "dependency", catalog }] : []),
      ],
    },
  };
  for (const [path, content] of Object.entries(json)) {
    writeFileSync(join(folder, path), JSON.stringify(content));
  }
  for (const [path, content] of Object.entries(files)) writeFileSync(join(folder, path), content);
}

/** `sharer` shares a function, that `greeter` does without (ADR 0109). */
export function sharingModules(dir: string) {
  const shared = { "public.ts": "export const greet = (name: string) => name;\n" };
  relatedModule(join(dir, "sharer"), "sharer", {}, "1.0.0", undefined, shared);
  const integrates = [{ extension: "alice/sharer" }];
  relatedModule(join(dir, "greeter"), "greeter", { integrates }, "1.0.0", undefined, {
    "src/greeter.ts": `import { optional } from "@neithly-com/sdk";\nconst sharer = optional("#extensions/alice/sharer");\nexport const hello = () => sharer?.greet("a");\n`,
  });
}

/** A module with a table, `shelf_books`. */
export function tableModule(folder: string) {
  relatedModule(folder, "shelf", { permissions: { tables: ["shelf_books"] } });
  const file = "src/books.table.ts";
  writeFileSync(join(folder, file), `export const books = snakeCase.table("shelf_books", {});\n`);
  writeFileSync(
    join(folder, "plans/default.json"),
    JSON.stringify({
      plan: 1,
      settings: {},
      operations: [
        { op: "files", paths: [file] },
        { op: "table", name: "shelf_books", file },
      ],
    }),
  );
}

/** A module whose only contribution is a hook, at `nestjs.imports@1`. */
export function hookModule(folder: string, id: string, name: string) {
  mkdirSync(join(folder, "plans"), { recursive: true });
  mkdirSync(join(folder, "src"));
  const file = `src/${id}.hook.ts`;
  const json = {
    "extension.json": {
      manifest: 2,
      kind: "module",
      id: `alice/${id}`,
      name,
      version: "1.0.0",
      targets: ["nestjs"],
      permissions: { hooks: ["nestjs.imports@1"] },
      engines: { "neithly-studio": ">=2026.12.23" },
    },
    ".source.json": {
      repository: "alice/extensions",
      folder: id,
      ref: "v1.0.0",
      commit: "e".repeat(40),
      installedAt: "2026-12-20T00:00:00.000Z",
    },
    "plans/default.json": {
      plan: 1,
      settings: {},
      operations: [
        { op: "files", paths: [file] },
        { op: "hook", at: "nestjs.imports@1", file },
      ],
    },
  };
  for (const [path, content] of Object.entries(json)) {
    writeFileSync(join(folder, path), JSON.stringify(content));
  }
  writeFileSync(join(folder, file), "export default 1;\n");
}

/** A sign-in with accounts of its own: it asks nothing of the people of the project. */
export function badgeModule(folder: string) {
  relatedModule(folder, "badge", {});
  const file = "src/badge.provider.ts";
  writeFileSync(join(folder, file), "export default 1;\n");
  const operations = [
    { op: "files", paths: [file] },
    { op: "provider", kind: "auth", name: "badge", file },
  ];
  writeFileSync(
    join(folder, "plans/default.json"),
    JSON.stringify({ plan: 1, settings: {}, operations }),
  );
}
