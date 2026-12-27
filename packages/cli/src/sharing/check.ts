import { scopedImports, sharedBy } from "@repo/extensions/sharing";

import { ExtensionError, readExtension } from "#src/extension";

import type { AddOptions } from "./add";
import { broughtIds, broughtOf } from "./brought";
import { type Listed, readRegistry, type Release, releaseFiles, releasesOf } from "./registry";
import { importsIn, isSource, npmPackagesIn, rangesIn } from "./shared-files";

/**
 * What `check` says of the extensions the code imports: one that is not there, a function that is
 * gone or changed in the last release its range takes, a name written as that of an npm package.
 * `notes` say what could not be compared: the network may be missing, which fails nothing.
 */
export async function checkShared(folder: string, { get, registry }: Omit<AddOptions, "from">) {
  const { files } = await readExtension(folder);
  const problems: string[] = [];
  const notes: string[] = [];
  const imports = importsIn(files);
  const npm = npmPackagesIn(files);
  const scoped = Object.entries(files).flatMap(([path, text]) =>
    isSource(path)
      ? scopedImports(text)
          .filter((id) => id !== "neithly-com/sdk" && !id.startsWith("repo/") && !npm.has(`@${id}`))
          .map((id) => ({ path, id }))
      : [],
  );
  if (imports.size === 0 && scoped.length === 0) return { problems, notes };

  let listed: Listed[] | undefined;
  try {
    listed = await readRegistry(get, registry);
  } catch (error) {
    if (!(error instanceof ExtensionError)) throw error;
    notes.push(`${error.message}. What the other extensions share today is not compared`);
  }
  const ranges = rangesIn(files);
  const known = new Set([
    ...(listed ?? []).map((each) => each.id),
    ...(await broughtIds(folder)),
    ...imports.keys(),
  ]);
  for (const { path, id } of scoped) {
    if (known.has(id)) {
      problems.push(`${path}: @${id} is an extension: write "#extensions/${id}"`);
    }
  }

  for (const [id, uses] of imports) {
    const brought = await broughtOf(folder, id);
    const found = listed?.find((each) => each.id === id);
    const where = uses[0]?.path ?? "extension.json";
    if (brought === undefined && listed !== undefined && found === undefined) {
      problems.push(`${where}: ${id} is not in the marketplace`);
      continue;
    }
    const range = ranges.get(id);
    const releases = found ? releasesOf(found, range) : [];
    const last = releases.at(-1);
    if (found && last === undefined) {
      problems.push(`extension.json: no release of ${id} is in ${range}`);
    }
    if (last === undefined && brought === undefined) {
      if (found === undefined) {
        problems.push(`${where}: what ${id} shares is not known: run neithly-studio extension add`);
      }
      continue;
    }
    const sharedIn = async (release: Release | undefined) => {
      if (!found || !release) return undefined;
      try {
        return sharedBy(await releaseFiles(get, found, release)) ?? new Map<string, string>();
      } catch (error) {
        if (!(error instanceof ExtensionError)) throw error;
        notes.push(`${error.message}. ${id} ${release.version} is not compared`);
        return undefined;
      }
    };
    // The version written against, and the last its range takes. In a copy just cloned nothing is
    // brought: the version the range starts from stands for the first.
    const first = brought || range === undefined ? undefined : releases[0];
    const from = brought?.version ?? first?.version;
    const to = last?.version ?? from;
    const before = brought ? sharedBy(brought.files) : await sharedIn(first);
    const after = to === from ? before : await sharedIn(last);
    for (const { path, names } of uses) {
      for (const name of names) {
        if (before && !before.has(name)) {
          problems.push(`${path}: ${id} ${from} does not share ${name}`);
        } else if (after && !after.has(name)) {
          problems.push(`${path}: ${id} ${to} no longer shares ${name}`);
        } else if (before && after && before.get(name) !== after.get(name)) {
          problems.push(
            `${path}: ${name} of ${id} changed between ${from} and ${to}: run neithly-studio extension add ${id}, then see that your code still fits`,
          );
        }
      }
    }
  }
  return { problems: [...new Set(problems)], notes };
}
