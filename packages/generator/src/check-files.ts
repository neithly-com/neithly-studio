import { execSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import type { Change } from "@repo/extensions/apply";

/** What the checks of a generated project do of its folder: a command, and the changes of an extension. */
export function runIn(folder: string, command: string) {
  console.log(`\n$ ${command}`);
  execSync(command, { cwd: folder, stdio: "inherit" });
}

/** The files of a project, as the tool reads them. */
export const fileOf = (project: string) => (path: string) => {
  const file = join(project, path);
  return existsSync(file) ? readFileSync(file, "utf8") : undefined;
};

/** Writes the changes of an extension in `project`, and gives the files it wrote. */
export function write(
  project: string,
  { changes, problems }: { changes: Change[]; problems: string[] },
) {
  if (problems.length > 0) throw new Error(`An extension of the check: ${problems.join(", ")}`);
  for (const { path, content } of changes) {
    const file = join(project, path);
    mkdirSync(dirname(file), { recursive: true });
    if (content === null) rmSync(file, { force: true });
    else writeFileSync(file, content);
  }
  return changes.filter((change) => change.content !== null).map((change) => change.path);
}

/** What the tool does once an extension came or went, before it commits. */
export function install(project: string) {
  runIn(project, "pnpm install --no-frozen-lockfile");
  runIn(project, "pnpm format");
}
