import { copyFile, lstat, mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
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

/** What is at a path, a link itself and not what it leads to; undefined when nothing is. */
export async function entryAt(path: string) {
  try {
    return await lstat(path);
  } catch {
    return undefined;
  }
}

/**
 * What a moved repository takes from the one before, and nothing else: git also follows other
 * files of a repository to configuration or objects kept elsewhere (`commondir`,
 * `objects/info/alternates`).
 */
const KEPT = ["HEAD", "packed-refs", "refs", "objects"];
const LEFT = new Set([
  join("objects", "info", "alternates"),
  join("objects", "info", "http-alternates"),
]);

const HEAD = /^(ref: refs\/heads\/\S+|[0-9a-f]{40})\n?$/;

/** Copies the folders and the files found at `path`, never a link nor what one leads to. */
async function copyPlain(from: string, to: string, path: string) {
  if (LEFT.has(path)) return;
  const entry = await entryAt(join(from, path));
  if (entry?.isFile()) await copyFile(join(from, path), join(to, path));
  if (!entry?.isDirectory()) return;
  await mkdir(join(to, path), { recursive: true });
  for (const name of await readdir(join(from, path))) await copyPlain(from, to, join(path, name));
}

/** The address of the remote a repository before kept, when the tool could have written it. */
async function remoteOf(repository: string, run: Run, options: CommandOptions) {
  const config = join(repository, "config");
  if (!(await entryAt(config))?.isFile()) return undefined;
  const { stdout } = await run("git", ["config", "--file", config, "--get", "remote.origin.url"], {
    ...options,
    accept: (code) => code === 1,
  });
  const url = stdout.toString().trim();
  const parsed = URL.parse(url);
  return parsed?.protocol === "https:" && !parsed.username && !parsed.password ? url : undefined;
}

/** Whether a project still holds a repository made before, in its own folder. */
export async function holdsRepository(root: string, projectId: string) {
  return (await entryAt(join(root, projectId, "repo.git")))?.isDirectory() ?? false;
}

/**
 * Moves the repository a project made before held in its folder, and says whether it did. Its
 * code could write it until now: a new repository is made of its history and its branches, with
 * the address of its remote.
 */
export async function moveRepository(root: string, projectId: string, run: Run) {
  const from = join(root, projectId, "repo.git");
  const to = repositoryDir(root, projectId);
  if (!(await holdsRepository(root, projectId)) || (await entryAt(to))) return false;
  await repositoriesFolder(root);
  const options = { cwd: dirname(to), timeoutMs: 30_000, env: { GIT_CONFIG: GIT_DEV_NULL } };
  const head = join(from, "HEAD");
  if (!(await entryAt(head))?.isFile() || !HEAD.test(await readFile(head, "utf8"))) {
    throw new Error("Its HEAD is not one of a repository");
  }
  const url = await remoteOf(from, run, options);
  // Made aside, then put in place at once: a start cut short finds the one before whole.
  const next = `${to}.next`;
  await rm(next, { recursive: true, force: true });
  await mkdir(join(next, "refs"), { recursive: true });
  await mkdir(join(next, "objects"));
  for (const path of KEPT) await copyPlain(from, next, path);
  const config = join(next, "config");
  await writeFile(config, "[core]\n\trepositoryformatversion = 0\n\tbare = true\n");
  if (url !== undefined) {
    const set = (key: string, value: string) =>
      run("git", ["config", "--file", config, key, value], options);
    await set("remote.origin.url", url);
    await set("remote.origin.fetch", "+refs/heads/*:refs/remotes/origin/*");
  }
  await rename(next, to);
  await rm(from, { recursive: true, force: true });
  return true;
}
