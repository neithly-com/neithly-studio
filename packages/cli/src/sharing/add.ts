import { resolve } from "node:path";

import { isExtensionId, PUBLIC_FILE, sharedBy } from "@repo/extensions/sharing";

import { ExtensionError, readExtension } from "#src/extension";

import { bring, broughtOf, compilerOf, declare } from "./brought";
import { type Get, readRegistry, releaseFiles, releasesOf } from "./registry";
import { type Files, importsIn, rangesIn, sharedFiles } from "./shared-files";

export type AddOptions = { get: Get; registry?: string | undefined; from?: string | undefined };

/**
 * Brings what `id` shares, in its last release; without `id`, what every extension the code imports
 * shares, in the version `extension.json` starts from. `from` is a folder on this machine, for an
 * extension not published yet.
 */
export async function addShared(
  root: string,
  id: string | undefined,
  { get, registry, from }: AddOptions,
) {
  if (id !== undefined && !isExtensionId(id)) {
    throw new ExtensionError(`${id} is not owner/name, as neithly-com/mail`);
  }
  const folder = resolve(root);
  const { files: own } = await readExtension(folder);
  const ranges = rangesIn(own);
  const wanted = id === undefined ? [...importsIn(own).keys()].toSorted() : [id];
  if (wanted.length === 0) {
    throw new ExtensionError(
      "The code imports no extension: name the one to bring, neithly-studio extension add <owner/name>",
    );
  }
  compilerOf(folder);
  const listed = from === undefined ? await readRegistry(get, registry) : [];
  const added: { id: string; version: string; before: string | undefined; names: string[] }[] = [];
  for (const each of wanted) {
    let version: string;
    let files: Files;
    if (from !== undefined) {
      const { files: local } = await readExtension(from);
      const manifest: { id?: string; version?: string } = JSON.parse(
        local["extension.json"] ?? "{}",
      );
      if (manifest.id !== each || manifest.version === undefined) {
        throw new ExtensionError(
          `${from} is not ${each}: its extension.json says ${manifest.id ?? "nothing"}. Run neithly-studio extension build there first`,
        );
      }
      version = manifest.version;
      files = await sharedFiles(async (path) => local[path]);
    } else {
      const found = listed.find((entry) => entry.id === each);
      if (!found) throw new ExtensionError(`${each} is not in the marketplace`);
      const range = id === undefined ? ranges.get(each) : undefined;
      const releases = releasesOf(found, range);
      const release = range === undefined ? releases.at(-1) : releases[0];
      if (!release) {
        throw new ExtensionError(
          `${each} has no release${range ? ` in ${range}` : ", or only previews"}`,
        );
      }
      version = release.version;
      files = await releaseFiles(get, found, release);
    }
    const shared = sharedBy(files);
    if (shared === undefined) {
      throw new ExtensionError(`${each} ${version} shares nothing: it has no ${PUBLIC_FILE}`);
    }
    const before = await broughtOf(folder, each).catch((error: unknown) => {
      // A copy that cannot be read is what this one replaces.
      if (error instanceof ExtensionError) return undefined;
      throw error;
    });
    await bring(folder, each, version, files);
    added.push({ id: each, version, before: before?.version, names: [...shared.keys()] });
  }
  await declare(folder);
  return added;
}
