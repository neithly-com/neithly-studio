import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";

/**
 * The folder of the tool in a home: `.neithly-studio`, or the one before the rename where only
 * that one exists, so that a developer's projects stay where they are.
 */
function toolHome(home: string) {
  const current = join(home, ".neithly-studio");
  const OLD_home = join(home, ".nocode-platform");
  return !existsSync(current) && existsSync(OLD_home) ? OLD_home : current;
}

/**
 * Where the projects live when WORKSPACES_DIR says nothing: `~/.neithly-studio/workspaces`, out
 * of any repository, as /data is in the image. Inside a repository, its .gitignore would hide the
 * files of the projects from their own tools: their oxlint finds no file to lint. One per user, as
 * the database of dev, which the checkouts of the platform share.
 *
 * Not in AppData on Windows: a process a packaged app starts (the Claude app, say) writes there
 * into a folder of that app's, which the same executor started from a terminal never sees.
 */
export function defaultWorkspacesDir(home: string = homedir()) {
  return join(toolHome(home), "workspaces");
}

/**
 * Where the tools of the extensions are installed when TOOLCHAINS_DIR says nothing: beside the
 * projects, shared by them all, as /data/toolchains is in the image.
 */
export function defaultToolchainsDir(home: string = homedir()) {
  return join(toolHome(home), "toolchains");
}

/** Where the API imports the extensions when EXTENSIONS_DIR says nothing: as the API's default. */
export function defaultExtensionsDir(home: string = homedir()) {
  return join(toolHome(home), "extensions");
}

/** The repository a folder is in: the nearest folder up that holds a `.git`, if any. */
export function repositoryAround(folder: string): string | undefined {
  let current = resolve(folder);
  for (;;) {
    if (existsSync(join(current, ".git"))) return current;
    const parent = dirname(current);
    if (parent === current) return undefined;
    current = parent;
  }
}
