import { lstat, mkdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import { type CommandOptions, type CommandResult, GIT_DEV_NULL } from "#src/command";

type Run = (bin: string, args: string[], options: CommandOptions) => Promise<CommandResult>;

/**
 * The repositories of the projects, out of their folders: the code of a project owns its folder,
 * and could rename a repository kept in it and put its own in its place.
 */
export const REPOSITORIES = ".repos";

export function repositoryDir(root: string, projectId: string) {
  return join(root, REPOSITORIES, projectId);
}

/** Makes the folder of the repositories: entered by their users, listed by none of them. */
export async function repositoriesFolder(root: string) {
  await mkdir(join(root, REPOSITORIES), { recursive: true, mode: 0o711 });
}

async function entryAt(path: string) {
  return lstat(path).catch(() => undefined);
}

/**
 * Moves the repository a project made before held in its folder, and says whether it did. Its
 * code could write it until now, and a configuration of git can name a program to run: only the
 * address of the remote is kept of it.
 */
export async function moveRepository(root: string, projectId: string, run: Run) {
  const from = join(root, projectId, "repo.git");
  const to = repositoryDir(root, projectId);
  // A link put there is not a repository.
  if (!(await entryAt(from))?.isDirectory() || (await entryAt(to))) return false;
  await repositoriesFolder(root);
  const config = join(from, "config");
  const options = { cwd: dirname(to), timeoutMs: 30_000, env: { GIT_CONFIG: GIT_DEV_NULL } };
  const url = (await entryAt(config))?.isFile()
    ? (
        await run("git", ["config", "--file", config, "--get", "remote.origin.url"], {
          ...options,
          accept: (code) => code === 1,
        })
      ).stdout
        .toString()
        .trim()
    : "";
  // Written aside, then put in place at once: a start cut short keeps the address.
  const next = join(from, "config.next");
  await rm(next, { recursive: true, force: true });
  await writeFile(next, "[core]\n\trepositoryformatversion = 0\n\tbare = true\n", { flag: "wx" });
  if (url !== "") {
    const set = (key: string, value: string) =>
      run("git", ["config", "--file", next, key, value], options);
    await set("remote.origin.url", url);
    await set("remote.origin.fetch", "+refs/heads/*:refs/remotes/origin/*");
  }
  await rm(join(from, "hooks"), { recursive: true, force: true });
  await rename(next, config);
  await rename(from, to);
  return true;
}
