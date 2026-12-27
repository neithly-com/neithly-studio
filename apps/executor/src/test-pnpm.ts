import { execFileSync } from "node:child_process";

/**
 * The pnpm of this repository, for the tests that run real installs: the one running them, else the
 * one pnpm picks from here (`packageManager`). Not the first of the PATH: run without pnpm
 * (`node_modules/.bin/vitest`), a machine with an older one there failed them (#1658).
 */
export function repositoryPnpm() {
  return (
    process.env.npm_execpath ??
    execFileSync("pnpm", ["exec", "node", "-p", "process.env.npm_execpath"], {
      cwd: import.meta.dirname,
      encoding: "utf8",
      // On Windows, `pnpm` is a `.cmd`, which needs a shell.
      shell: process.platform === "win32",
    }).trim()
  );
}
