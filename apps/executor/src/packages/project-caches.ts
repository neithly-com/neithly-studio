import { readdir } from "node:fs/promises";
import { join } from "node:path";

import { isMissing } from "#src/failures";

/** The names in a folder, none when it is not there. */
async function namesIn(folder: string) {
  try {
    return await readdir(folder);
  } catch (error) {
    if (isMissing(error)) return [];
    throw error;
  }
}

/**
 * What a project linked from the shared store (ADR 0095) can lose: what pnpm kept of the registry
 * and, with `ownStore`, the store it had before.
 *
 * What pnpm keeps of the registry was about 130 MB after the first lockfile, most of what such a
 * project took on the disk (#2267). An install from the store reads none of it; only a resolution
 * does, and fetches it again in about two seconds. The rest of `.cache/pnpm` is small and stays
 * (the lockfiles already verified). A project with no view keeps everything: its installs may
 * check the lockfile against it.
 */
export async function cachesOf(home: string, ownStore: boolean): Promise<string[]> {
  const kept = await namesIn(home);
  if (!kept.includes(".store-view")) return [];
  const found = ownStore && kept.includes(".pnpm-store") ? [join(home, ".pnpm-store")] : [];
  const cache = join(home, ".cache", "pnpm");
  // One folder per format of the cache: `v12/metadata`, `v12/metadata-full`.
  for (const format of (await namesIn(cache)).filter((name) => /^v\d+$/.test(name))) {
    for (const name of await namesIn(join(cache, format))) {
      if (name.startsWith("metadata")) found.push(join(cache, format, name));
    }
  }
  return found;
}
