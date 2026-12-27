import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

import { type Change, planInstall, planRemove } from "@repo/extensions/apply";
import { buildPlans } from "@repo/extensions/build";
import { extensionSchema } from "@repo/extensions/extension";
import { runtimeFiles } from "@repo/extensions/runtime-files";

const PLATFORM = resolve(import.meta.dirname, "../../..");
const FIXTURES = resolve(import.meta.dirname, "../fixtures");

/** The witness extensions: what each is made of is in `fixtures/<folder>`. */
export const WITNESS = {
  folder: "witness",
  id: "nocode/witness",
  paths: ["src/stop.hook.ts", "src/witness.hook.ts", "src/witness.module.ts"],
};
/** It has events and workflows (ADR 0097): only an application with the engine takes it. */
export const TICKETS = {
  folder: "witness-events",
  id: "nocode/tickets",
  paths: [
    "src/ticket-sold.event.ts",
    "src/ticket-printed.event.ts",
    "src/sell.route.ts",
    "src/print-ticket.workflow.ts",
    "src/count-seats.workflow.ts",
    "src/say.ts",
  ],
};

/** It asks for two services (ADR 0104): files, which it keeps itself, and e-mails. */
export const LETTERS = {
  folder: "witness-services",
  id: "nocode/letters",
  paths: ["src/send-letter.route.ts", "src/kept.answer.ts"],
};

/** It works on tables of the project, matched as the tool writes it (ADR 0100). */
export const TEAMS = {
  folder: "witness-tables",
  id: "nocode/teams",
  paths: [
    "src/people.ts",
    "src/groups.type.ts",
    "src/members.table.ts",
    "src/client-id.provider.ts",
    "src/me.route.ts",
  ],
};

/** The files of a witness extension, by their path in it. */
export const witnessFile = (folder: string) => (path: string) =>
  readFileSync(join(FIXTURES, folder, path.replace(/^src\//, "")), "utf8");

export const fileOf = (project: string) => (path: string) => {
  const file = join(project, path);
  return existsSync(file) ? readFileSync(file, "utf8") : undefined;
};

/** Writes the changes of an extension in `project`, and gives the files it wrote. */
export function write(
  project: string,
  { changes, problems }: { changes: Change[]; problems: string[] },
) {
  if (problems.length > 0) throw new Error(`The witness extension: ${problems.join(", ")}`);
  for (const { path, content } of changes) {
    const file = join(project, path);
    mkdirSync(dirname(file), { recursive: true });
    if (content === null) rmSync(file, { force: true });
    else writeFileSync(file, content);
  }
  return changes.filter((change) => change.content !== null).map((change) => change.path);
}

/** Adds a witness extension to applications of `project`, by what the tool uses for it. */
export function addExtension(
  project: string,
  { folder, id, paths }: typeof WITNESS,
  apps: readonly string[] = ["api"],
  /** What a release changes of the first one. */
  release?: { version: string; change: (path: string, text: string) => string },
) {
  const first = witnessFile(folder);
  const extensionFile = (path: string) => release?.change(path, first(path)) ?? first(path);
  const extension = extensionSchema.parse({
    manifest: 2,
    kind: "module",
    id,
    name: "Witness",
    version: release?.version ?? "1.0.0",
    targets: ["nestjs"],
  });
  const built = buildPlans(
    { id, targets: ["nestjs"] },
    Object.fromEntries(paths.map((path) => [path, extensionFile(path)])),
  );
  const [chosen] = built.plans;
  if (!chosen) throw new Error(`The witness extension: ${built.problems.join(", ")}`);
  const sdkFiles = runtimeFiles(join(PLATFORM, "packages/extension-sdk"));
  const added = planInstall({
    extension,
    plan: chosen.plan,
    settings: {},
    apps: apps.map((each) => ({ folder: each, kind: "nestjs" })),
    source: { repository: id, folder: "", commit: "0".repeat(40) },
    extensionFile,
    projectFile: fileOf(project),
    // As the tool gives it: nothing for a file the version installed did not have, its plan here.
    baseFile: (path) => (paths.includes(path) ? first(path) : undefined),
    sdkFiles,
  });
  const written = write(project, { ...added, problems: [...built.problems, ...added.problems] });
  return { slug: extension.key, sdkFiles, written };
}

export function removeExtension(
  project: string,
  { slug, sdkFiles }: Pick<ReturnType<typeof addExtension>, "slug" | "sdkFiles">,
) {
  const projectFile = fileOf(project);
  write(project, planRemove({ slug, deleteTables: false, projectFile, sdkFiles }));
}

/** The witness of the workflows updated, then removed and added again, in the applications of `project`. */
export function changesOf(project: string, apps: readonly string[], build: () => void) {
  const release = {
    version: "2.0.0",
    change: (path: string, text: string) =>
      path === "src/print-ticket.workflow.ts"
        ? text
            .replace(`"Tell the project"`, `"Tell everyone"`)
            .replace(`say("told")`, `say("told otherwise")`)
        : text,
  };
  const add = () => addExtension(project, TICKETS, apps, release);
  return {
    update() {
      add();
      build();
    },
    addAgain() {
      removeExtension(project, add());
      add();
      build();
    },
  };
}
