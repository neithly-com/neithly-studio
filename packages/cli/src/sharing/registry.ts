import { posix } from "node:path";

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
  let index: unknown;
  try {
    const response = await get(url);
    if (!response.ok) throw new Error(`it answered ${response.status}`);
    index = await response.json();
  } catch (error) {
    throw new ExtensionError(`The marketplace cannot be read: ${messageOf(error)}`);
  }
  const { extensions } = z.object({ extensions: z.array(z.unknown()) }).parse(index);
  return extensions.flatMap((each) => listedSchema.safeParse(each).data ?? []);
}

/** The releases of an extension that can be used, the oldest first, in `range` when one is given. */
export const releasesOf = (listed: Listed, range?: string) =>
  listed.versions
    .flatMap((release) => {
      const parsed = parseVersion(release.version);
      const isUsable =
        !release.revoked && (range === undefined || versionInRange(release.version, range));
      return parsed !== undefined && isUsable ? [{ release, parsed }] : [];
    })
    .toSorted((a, b) => compareVersions(a.parsed, b.parsed))
    .map(({ release }) => release);

export function releaseFiles(get: Get, listed: Listed, release: Release) {
  return sharedFiles(async (path) => {
    const url = `${RAW}/${listed.repository}/${release.commit}/${posix.join(listed.path, path)}`;
    let response: Response;
    try {
      response = await get(url);
    } catch (error) {
      throw new ExtensionError(`${url} cannot be read: ${messageOf(error)}`);
    }
    if (response.status === 404) return undefined;
    if (!response.ok) throw new ExtensionError(`${url} cannot be read: ${response.status}`);
    const text = await response.text();
    if (text.length > MAX_BYTES) throw new ExtensionError(`${url} is too large`);
    return text;
  });
}
