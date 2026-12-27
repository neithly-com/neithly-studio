import { execFile } from "node:child_process";
import { promisify } from "node:util";

import { compareReleases } from "@repo/extensions/check";

import { ExtensionError, readExtension } from "#src/extension";

const git = async (folder: string, args: readonly string[]) =>
  (await promisify(execFile)("git", ["-C", folder, ...args], { maxBuffer: 64 * 1024 * 1024 }))
    .stdout;

/** The events and the workflows of an extension as the commit or the tag `since` has them. */
async function releaseOf(folder: string, since: string) {
  try {
    // Resolved first: what follows is given a commit, never an option of git.
    const commit = (
      await git(folder, ["rev-parse", "--verify", "--end-of-options", `${since}^{commit}`])
    ).trim();
    const listed = await git(folder, ["ls-tree", "-r", "-z", "--name-only", commit, "--", "."]);
    const paths = listed.split("\0").filter((path) => /\.(?:event|workflow)\.ts$/.test(path));
    const texts = paths.map(async (path) => {
      const text = await git(folder, ["show", `${commit}:./${path}`]);
      return [path, text] as const;
    });
    return Object.fromEntries(await Promise.all(texts));
  } catch (error) {
    const { stderr, message = "" }: { stderr?: string; message?: string } =
      error instanceof Error ? error : {};
    const said = stderr?.trim() || message;
    throw new ExtensionError(`${since} cannot be read in the git repository of ${folder}: ${said}`);
  }
}

/**
 * What the extension changes of its last release, the commit or the tag `since`, that the projects
 * which have it would feel (ADR 0097).
 */
export async function compareWithRelease(folder: string, since: string) {
  const { files } = await readExtension(folder);
  return compareReleases(await releaseOf(folder, since), files);
}
