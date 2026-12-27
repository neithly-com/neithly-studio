import { describe, expect, it } from "vitest";

import { planInstall, planInstallSet, planRemove, readLock, type InstallInput } from "../apply";
import { type BuildDefinition, buildPlans } from "../build";
import { checkExtension } from "../check";
import { extensionSchema } from "../extension";
import { manifestOf } from "../manifest";

const APP_MODULE = `import { Module } from "@nestjs/common";

@Module({
imports: [],
})
export class AppModule {}`;
const PROJECT: Record<string, string> = {
  "pnpm-workspace.yaml": `packages:\n  - apps/*\n  - packages/*\n\ncatalog:\n  "@nestjs/common": ^12.3.2\n  zod: ^4.6.7\n`,
  "apps/api/package.json": `${JSON.stringify({ name: "api", dependencies: {} }, null, 2)}\n`,
  "apps/api/src/app.module.ts": APP_MODULE,
};

const written = (
  id: string,
  version: string,
  files: Record<string, string>,
  versions: Record<string, string> = {},
) => {
  const definition: BuildDefinition & Record<string, unknown> = {
    id,
    version,
    name: id,
    targets: ["nestjs"],
  };
  const { plans, problems } = buildPlans(definition, files);
  const manifest = manifestOf(definition, files, plans, {}, versions);
  return { definition, files, plans, problems, manifest };
};

const input = (
  module: ReturnType<typeof written>,
  project: Record<string, string>,
): InstallInput => ({
  extension: extensionSchema.parse(module.manifest),
  plan: module.plans[0]!.plan,
  settings: {},
  apps: [{ folder: "api", kind: "nestjs" }],
  source: { repository: "a/b", folder: "", commit: "c".repeat(40) },
  extensionFile: (path) => module.files[path],
  projectFile: (path) => project[path],
  sdkFiles: [{ path: "package.json", content: "{}\n" }],
});

const applied = (
  project: Record<string, string>,
  result: { problems: string[]; changes: { path: string; content: string | null }[] },
) => {
  expect(result.problems).toEqual([]);
  const next = { ...project };
  for (const { path, content } of result.changes) {
    if (content === null) delete next[path];
    else next[path] = content;
  }
  return next;
};

const mail = (version = "1.2.0", name = "sendMail") =>
  written("neithly-com/mail", version, {
    "public.ts": `export { ${name} } from "./src/send";\n`,
    "src/send.ts": `export const ${name} = async (to: string) => to;\n`,
  });
const reminders = written(
  "ada/reminders",
  "1.0.0",
  {
    "src/remind.ts": `import { sendMail } from "#extensions/neithly-com/mail";\nexport const remind = () => sendMail("a");\n`,
  },
  { "neithly-com/mail": "1.2.0" },
);
const notes = written(
  "ada/notes",
  "1.0.0",
  {
    "src/note.ts": `import { optional } from "@neithly-com/sdk";\nconst mail = optional("#extensions/neithly-com/mail");\nexport const note = () => mail?.sendMail("a");\n`,
  },
  { "neithly-com/mail": "1.2.0" },
);

const dependencies = (project: Record<string, string>, key: string) =>
  JSON.parse(project[`packages/${key}/package.json`]!).dependencies as Record<string, string>;

describe("the manifest of an extension that imports others", () => {
  it("says what it needs and what it adapts to, from the version written against", () => {
    expect(reminders.manifest).toMatchObject({
      requires: [{ extension: "neithly-com/mail", range: "^1.2.0" }],
      engines: { "neithly-studio": ">=2026.12.27" },
    });
    expect(reminders.manifest).not.toHaveProperty("integrates");
    expect(notes.manifest).toMatchObject({
      integrates: [{ extension: "neithly-com/mail", range: "^1.2.0" }],
    });
    expect(notes.manifest).not.toHaveProperty("requires");
  });

  const again = (relations: object, version?: string) =>
    manifestOf(
      reminders.definition,
      reminders.files,
      reminders.plans,
      relations as Record<string, unknown>,
      version === undefined ? {} : { "neithly-com/mail": version },
    ).requires;

  it("keeps what the author wrote, and follows a later version", () => {
    const capability = { capability: "auth.user@1" };
    const range = (text: string) => [{ extension: "neithly-com/mail", range: text }];
    expect(again({ requires: [capability, ...range("^1.2.0")] })).toEqual([
      capability,
      ...range("^1.2.0"),
    ]);
    expect(again({ requires: range("^1.2.0") }, "1.4.0")).toEqual(range("^1.4.0"));
    expect(again({ requires: range(">=1.0.0 <3.0.0") }, "1.4.0")).toEqual(range(">=1.0.0 <3.0.0"));
    expect(again({ requires: range("^1.2.0") }, "2.0.0")).toEqual(range("^2.0.0"));
    // One that was optional, and is now imported.
    expect(again({ integrates: range("^1.2.0") })).toEqual(range("^1.2.0"));
  });

  it("is refused by check when it does not say them", () => {
    const check = (manifest: unknown) =>
      checkExtension({ ...reminders, manifest, images: {} }).filter((each) =>
        /requires|engines/.test(each),
      );
    expect(check(reminders.manifest)).toEqual([]);
    expect(check({ ...reminders.manifest, requires: undefined, engines: {} })).toEqual([
      expect.stringMatching(/has to be >=2026.12.27 or later, .* neithly-com\/mail/),
      "extension.json: requires is not what extension.ts says: run neithly-studio extension build",
    ]);
  });

  it("is not built from a name that leads nowhere", () => {
    const { problems } = written("ada/a", "1.0.0", {
      "src/a.ts": `import "#extensions/mail";\nimport "#extensions/ada/a";\n`,
    });
    expect(problems).toEqual([
      expect.stringMatching(/^src\/a.ts: "#extensions\/mail" is not the name/),
      expect.stringMatching(/^src\/a.ts: it imports its own extension/),
    ]);
  });
});

describe("the build of an extension that imports others", () => {
  const problemsOf = (files: Record<string, string>) => written("ada/a", "1.0.0", files).problems;

  it("refuses one that is both needed and optional, even for a type", () => {
    const problems = problemsOf({
      "src/a.ts": `import type { Mail } from "#extensions/ada/mail";\n`,
      "src/b.ts": `const mail = optional("#extensions/ada/mail");\n`,
    });
    expect(problems).toEqual([
      expect.stringMatching(/^src\/b.ts: ada\/mail is read with optional.* in src\/a.ts/),
    ]);
  });

  it("asks for the names of what is shared again", () => {
    const star = (from: string) => problemsOf({ "public.ts": `export * from "${from}";\n` });
    expect(star("#extensions/ada/mail")).toEqual([
      expect.stringMatching(/^public.ts: export \* from .* does not say what is shared/),
    ]);
    expect(problemsOf({ "public.ts": `export type * from "#extensions/ada/mail";` })).toHaveLength(
      1,
    );
    expect(star("./src/a")).toEqual([]);
  });
});

describe("installing an extension that imports another", () => {
  it("links it to the package of the other", () => {
    const project = applied(
      PROJECT,
      planInstallSet([input(mail(), PROJECT), input(reminders, PROJECT)]),
    );
    expect(project["packages/ada--reminders/src/remind.ts"]).toContain(
      `from "@repo/neithly-com--mail/public"`,
    );
    expect(dependencies(project, "ada--reminders")).toHaveProperty(
      ["@repo/neithly-com--mail"],
      "workspace:*",
    );
    // Installed again, nothing moves.
    expect(planInstall(input(reminders, project)).changes).toEqual([]);
  });

  it("is refused without the other, and when the other shares less", () => {
    expect(planInstall(input(reminders, PROJECT)).problems).toEqual([
      "ada/reminders needs neithly-com/mail, which is not in the project",
    ]);
    const project = applied(
      PROJECT,
      planInstallSet([input(mail(), PROJECT), input(reminders, PROJECT)]),
    );
    const message =
      "ada/reminders uses sendMail of neithly-com/mail, which version 1.3.0 does not share";
    const update = input(mail("1.3.0", "send"), project);
    expect(planInstall(update).problems).toEqual([message]);
    expect(planInstallSet([update])).toMatchObject({ problems: [message], changes: [] });
    const closed = written("neithly-com/mail", "1.3.0", { "src/a.ts": "export const a = 1;\n" });
    expect(planInstall(input(closed, project)).problems).toEqual([
      "ada/reminders imports neithly-com/mail, which shares nothing: it has no public.ts",
    ]);
  });

  it("goes without the optional one, linked as it comes and goes", () => {
    const alone = applied(PROJECT, planInstall(input(notes, PROJECT)));
    const links = "packages/ada--notes/extension-links.ts";
    const code = alone["packages/ada--notes/src/note.ts"];
    expect(alone[links])
      .toBe(`// Written by the tool (ADR 0109): the extensions this one adapts to, and which are installed.
/* oxlint-disable typescript/no-explicit-any */
import type { AbsentFunction } from "@repo/extension-sdk";

export const extensionLinks = {
  "#extensions/neithly-com/mail": undefined as
    | {
        sendMail: AbsentFunction;
        [name: string]: any;
      }
    | undefined,
};
`);
    expect(dependencies(alone, "ada--notes")).not.toHaveProperty(["@repo/neithly-com--mail"]);

    const both = applied(alone, planInstall(input(mail(), alone)));
    expect(both[links]).toContain(`import * as extension1 from "@repo/neithly-com--mail/public";`);
    expect(dependencies(both, "ada--notes")).toHaveProperty(["@repo/neithly-com--mail"]);
    expect(both["packages/ada--notes/src/note.ts"]).toBe(code);

    const remove = (slug: string, project: Record<string, string>) =>
      planRemove({
        slug,
        deleteTables: false,
        projectFile: (path) => project[path],
        sdkFiles: [{ path: "package.json", content: "{}\n" }],
      });
    const again = applied(both, remove("neithly-com--mail", both));
    expect(again[links]).toBe(alone[links]);
    expect(dependencies(again, "ada--notes")).toEqual(dependencies(alone, "ada--notes"));
    const none = applied(again, remove("ada--notes", again));
    expect(Object.keys(none).filter((path) => path.startsWith("packages/ada--notes"))).toEqual([]);
    expect(readLock(none["neithly-studio.extensions.json"]).extensions).toEqual({});
  });

  it("refuses two that import each other, even where they do without", () => {
    const back = written("neithly-com/mail", "1.2.0", {
      "public.ts": `import { optional } from "@neithly-com/sdk";\nconst notes = optional("#extensions/ada/notes");\nexport const sendMail = () => notes?.note();\n`,
    });
    const loop = [expect.stringMatching(/^These extensions need each other: /)];
    const shared = written("ada/notes", "1.0.0", {
      ...notes.files,
      "public.ts": `export { note } from "./src/note";\n`,
    });
    expect(planInstallSet([input(back, PROJECT), input(shared, PROJECT)]).problems).toEqual(loop);
    const project = applied(PROJECT, planInstall(input(shared, PROJECT)));
    expect(planInstall(input(back, project)).problems).toEqual(loop);
  });
});
