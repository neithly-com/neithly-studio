import { describe, expect, it } from "vitest";

import { followLinks } from "./element-links";
import { planSchema } from "./plan";

// What an element turned off takes with it: the files and the variables that only it served.

const FILES: Record<string, string> = {
  "src/login.route.ts": `import { hash } from "./password";\nexport default 1;\n`,
  "src/forgot.route.ts": `import { sendReset } from "./reset";\nexport default 2;\n`,
  "src/reset.route.ts": `import { sendReset } from "./reset";\nexport default 3;\n`,
  "src/reset.ts": `import { mail } from "./mailer";\nexport const sendReset = () => mail(process.env.AUTH_RESET_URL);\n`,
  "src/mailer.ts": `export const mail = (to?: string) => to;\n`,
  "src/password.ts": `export const hash = process.env.AUTH_SECRET;\n`,
  "src/notes.ts": `// nobody imports this file\nexport const notes = 1;\n`,
  "src/users.table.ts": `export const users = 1;\n`,
};
const plan = (more: unknown[] = []) =>
  planSchema.parse({
    plan: 1,
    settings: {},
    operations: [
      { op: "files", paths: Object.keys(FILES) },
      { op: "env", name: "AUTH_SECRET", secret: true },
      { op: "env", name: "AUTH_RESET_URL", default: "http://localhost" },
      { op: "table", name: "acme_users", file: "src/users.table.ts" },
      { op: "route", method: "POST", path: "/auth/login", file: "src/login.route.ts" },
      { op: "route", method: "POST", path: "/auth/forgot", file: "src/forgot.route.ts" },
      { op: "route", method: "POST", path: "/auth/reset", file: "src/reset.route.ts" },
      ...more,
    ],
  });
const read = (path: string) => FILES[path];
const FORGOT = "route:POST /auth/forgot";
const RESET = "route:POST /auth/reset";

describe("what an element that is off takes with it", () => {
  it("takes the files and the variable that only its routes served, and says which", () => {
    expect(followLinks(plan(), read, new Set([FORGOT, RESET]))).toEqual(
      new Map([
        ["file:src/reset.ts", [FORGOT, RESET]],
        ["file:src/mailer.ts", [FORGOT, RESET]],
        ["env:AUTH_RESET_URL", [FORGOT, RESET]],
      ]),
    );
  });

  it("takes nothing while a route that stays still reaches the file", () => {
    expect(followLinks(plan(), read, new Set([FORGOT]))).toEqual(new Map());
  });

  it("keeps a file a hook, a node, a provider or a check names, with what it imports", () => {
    const withHook = plan([{ op: "hook", at: "nestjs.imports@1", file: "src/reset.ts" }]);
    expect(followLinks(withHook, read, new Set([FORGOT, RESET]))).toEqual(new Map());
  });

  it("keeps what `public.ts` shares, which other extensions import, unless it is off by hand", () => {
    const files: Record<string, string> = {
      "public.ts": `export { send } from "./src/send";\n`,
      "src/send.ts": `export const send = () => process.env.MAIL_FROM;\n`,
      "src/a.route.ts": `import { send } from "./send";\n`,
      "src/b.route.ts": `import { send } from "../public";\n`,
    };
    const shared = planSchema.parse({
      plan: 1,
      settings: {},
      operations: [
        { op: "files", paths: Object.keys(files) },
        { op: "env", name: "MAIL_FROM", default: "a@b.c" },
        { op: "route", method: "GET", path: "/a", file: "src/a.route.ts" },
        { op: "route", method: "GET", path: "/b", file: "src/b.route.ts" },
      ],
    });
    const linked = (...off: string[]) => [
      ...followLinks(shared, (path) => files[path], new Set(off)).keys(),
    ];
    expect(linked("route:GET /a")).toEqual([]);
    expect(linked("route:GET /a", "route:GET /b")).toEqual([]);
    expect(linked("route:GET /a", "route:GET /b", "file:public.ts")).toEqual([
      "file:src/send.ts",
      "env:MAIL_FROM",
    ]);
  });

  it("keeps a variable another file that stays names", () => {
    const files: Record<string, string> = {
      ...FILES,
      "src/login.route.ts": `${FILES["src/login.route.ts"]}// AUTH_RESET_URL\n`,
    };
    const result = followLinks(plan(), (path) => files[path], new Set([FORGOT, RESET]));
    expect([...result.keys()]).toEqual(["file:src/reset.ts", "file:src/mailer.ts"]);
  });

  it("never turns off a table, a workflow, a route or an event, whatever it served", () => {
    const withTable: Record<string, string> = {
      ...FILES,
      "src/forgot.route.ts": `import { users } from "./users.table";\n${FILES["src/forgot.route.ts"]}`,
    };
    const result = followLinks(plan(), (path) => withTable[path], new Set([FORGOT, RESET]));
    expect([...result.keys()].some((id) => id.startsWith("table:"))).toBe(false);
  });

  it("leaves a file nobody imports, and what only a file turned off by hand names", () => {
    expect(followLinks(plan(), read, new Set([FORGOT, RESET])).has("file:src/notes.ts")).toBe(
      false,
    );
    expect(followLinks(plan(), read, new Set(["file:src/notes.ts"]))).toEqual(new Map());
  });

  it("reads an import of a directory, of a dynamic import, and one that goes up a folder", () => {
    const files: Record<string, string> = {
      "src/a/forgot.route.ts": `const m = await import("../shared/reset");\n`,
      "src/shared/reset/index.ts": `export const x = 1;\n`,
    };
    const plan2 = planSchema.parse({
      plan: 1,
      settings: {},
      operations: [
        { op: "files", paths: Object.keys(files) },
        { op: "route", method: "POST", path: "/f", file: "src/a/forgot.route.ts" },
      ],
    });
    expect([
      ...followLinks(plan2, (path) => files[path], new Set(["route:POST /f"])).keys(),
    ]).toEqual(["file:src/shared/reset/index.ts"]);
  });
  it("reads `./x.js` as the file `x.ts` it stands for, so that a file still used stays", () => {
    const files: Record<string, string> = {
      "src/a.route.ts": `import { x } from "./shared.js";\n`,
      "src/b.route.ts": `import { x } from "./shared.js";\n`,
      "src/shared.ts": `export const x = 1;\n`,
    };
    const both = planSchema.parse({
      plan: 1,
      settings: {},
      operations: [
        { op: "files", paths: Object.keys(files) },
        { op: "route", method: "GET", path: "/a", file: "src/a.route.ts" },
        { op: "route", method: "GET", path: "/b", file: "src/b.route.ts" },
      ],
    });
    const read2 = (path: string) => files[path];
    expect(followLinks(both, read2, new Set(["route:GET /a"]))).toEqual(new Map());
    expect([...followLinks(both, read2, new Set(["route:GET /a", "route:GET /b"])).keys()]).toEqual(
      ["file:src/shared.ts"],
    );
  });

  it("keeps what a file imports when a hook names the file of a route that is off", () => {
    const files: Record<string, string> = {
      "src/a.route.ts": `import { x } from "./helper";\n`,
      "src/helper.ts": `export const x = 1;\n`,
    };
    const hooked = planSchema.parse({
      plan: 1,
      settings: {},
      operations: [
        { op: "files", paths: Object.keys(files) },
        { op: "route", method: "GET", path: "/a", file: "src/a.route.ts" },
        { op: "hook", at: "nestjs.imports@1", file: "src/a.route.ts" },
      ],
    });
    expect(followLinks(hooked, (path) => files[path], new Set(["route:GET /a"]))).toEqual(
      new Map(),
    );
  });
});
