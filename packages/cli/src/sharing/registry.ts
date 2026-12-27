import { posix } from "node:path";

import { PUBLIC_FILE } from "@repo/extensions/sharing";
import { compareVersions, parseVersion, versionInRange } from "@repo/extensions/versions";
import { z } from "zod";

import { ExtensionError } from "#src/extension";

import { MAX_BYTES, messageOf, sharedFiles } from "./shared-files";

const REGISTRY = "https://neithly-com.github.io/neithly-studio-registry/index.json";
const RAW = "https://raw.githubusercontent.com";
/** What the command reads of the registry: the rest of its index is for the console. */
const listedSchema = z.object({
  id: z.string(),
  repository: z.string().regex(/^[\w.-]+\/[\w.-]+$/),
  path: z.string().regex(/^(?!.*(?:^|\/)\.\.(?:\/|$))[\w./-]*$/),
  versions: z.array(
    z.object({
      version: z.string(),
      commit: z.string().regex(/^[0-9a-f]{40}$/),
      revoked: z.boolean(),
    }),
  ),
});
const indexSchema = z.object({ extensions: z.array(z.unknown()) });
export type Listed = z.infer<typeof listedSchema>;
export type Release = Listed["versions"][number];

/** How the command reaches the registry and the sources it lists: `fetch`, or the tests' own. */
export type Get = (url: string) => Promise<Response>;
export const getOverNetwork: Get = (url) =>
  fetch(url, {
    headers: { "User-Agent": "neithly-studio" },
    signal: AbortSignal.timeout(20_000),
  });

/** The extensions the registry lists, those this command cannot read left out. */
export async function readRegistry(get: Get, url = REGISTRY): Promise<Listed[]> {
  try {
    const response = await get(url);
    if (!response.ok) throw new Error(`it answered ${response.status}`);
    const { extensions } = indexSchema.parse(await response.json());
    return extensions.flatMap((each) => listedSchema.safeParse(each).data ?? []);
  } catch (error) {
    throw new ExtensionError(`The marketplace cannot be read: ${messageOf(error)}`);
  }
}

/**
 * The releases of an extension that can be used, the oldest first, in `range` when one is given. A
 * preview is one only for a range that names it.
 */
export const releasesOf = (listed: Listed, range?: string) =>
  listed.versions
    .flatMap((release) => {
      const parsed = parseVersion(release.version);
      if (parsed === undefined || release.revoked) return [];
      const isTaken =
        range === undefined ? parsed.pre === null : versionInRange(release.version, range);
      return isTaken ? [{ release, parsed }] : [];
    })
    .toSorted((a, b) => compareVersions(a.parsed, b.parsed))
    .map(({ release }) => release);

/** What a release shares, read from its sources; empty when it shares nothing. */
export async function releaseFiles(get: Get, listed: Listed, release: Release) {
  const urlOf = (path: string) =>
    `${RAW}/${listed.repository}/${release.commit}/${posix.join(listed.path, path)}`;
  const read = async (path: string) => {
    const url = urlOf(path);
    try {
      const response = await get(url);
      if (response.status === 404) return undefined;
      if (!response.ok) throw new Error(`${response.status}`);
      const text = await response.text();
      if (text.length > MAX_BYTES) throw new Error("it is too large");
      return text;
    } catch (error) {
      throw new ExtensionError(`${url} cannot be read: ${messageOf(error)}`);
    }
  };
  const files = await sharedFiles(read);
  // Every release has this file: without it, the repository is gone or private, and nothing says
  // that the extension stopped sharing.
  if (files[PUBLIC_FILE] === undefined && (await read("extension.json")) === undefined) {
    throw new ExtensionError(`${urlOf("extension.json")} cannot be read: 404`);
  }
  return files;
}
