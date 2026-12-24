import { LOCK_FILE, emptyLock, readLock } from "./lock";
import { type Screen, type ScreenProblem, readScreens } from "./screens";
import { type RegistryVerdict, isOfficial } from "./signature";

/**
 * The screens a branch shows (ADR 0090): those of the files as they are in its changes over its
 * head, drawn only for an extension the signed registry vouches for. Nothing runs here.
 */

export interface BranchScreen {
  /** The folder of its package, `packages/<extension>`. */
  extension: string;
  screen: Screen;
}

export interface HiddenExtension {
  extension: string;
  /** Why the tool does not draw it: it is not official, or no longer as it was signed. */
  reason: "unknown" | "revoked" | "modified" | "extra_file" | "no_registry";
}

export interface BranchScreens {
  screens: BranchScreen[];
  hidden: HiddenExtension[];
  problems: ScreenProblem[];
  /** The registry is past its date: shown as "not rechecked", granting nothing new. */
  stale: boolean;
}

const SCREEN_FILE = /^packages\/([^/]+)\/(.+\.screen\.json)$/;

export async function screensOfBranch(input: {
  /** Every path of the branch with its changes: added files in, deleted files out. */
  paths: readonly string[];
  /** The text of a path as it is in the changes, or undefined when it holds none. */
  read: (path: string) => Promise<string | undefined>;
  /** Null when the instance has no registry: then no extension is official. */
  verdict: Extract<RegistryVerdict, { ok: true }> | null;
  /** `official` (the default of the tool) draws only official extensions. */
  mode: "official" | "all";
}): Promise<BranchScreens> {
  const byExtension = new Map<string, string[]>();
  for (const path of input.paths) {
    const found = SCREEN_FILE.exec(path);
    if (found?.[1]) byExtension.set(found[1], [...(byExtension.get(found[1]) ?? []), path]);
  }
  // A lock a person broke by hand must not break the page: its version is only a hint, the hashes decide.
  const lock = await input
    .read(LOCK_FILE)
    .then(readLock)
    .catch(() => emptyLock());
  const result: BranchScreens = {
    screens: [],
    hidden: [],
    problems: [],
    stale: input.verdict?.stale ?? false,
  };
  for (const [extension, files] of [...byExtension].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const texts: Record<string, string> = {};
    for (const path of files) {
      const text = await input.read(path);
      if (text !== undefined) texts[path.slice(`packages/${extension}/`.length)] = text;
    }
    if (input.mode === "official") {
      if (!input.verdict) {
        result.hidden.push({ extension, reason: "no_registry" });
        continue;
      }
      const version = lock.extensions[extension]?.version ?? "";
      const verdict = await isOfficial(input.verdict, extension, version, texts);
      if (!verdict.official) {
        result.hidden.push({ extension, reason: verdict.reason });
        continue;
      }
    }
    const read = readScreens(texts);
    result.screens.push(...read.screens.map((screen) => ({ extension, screen })));
    result.problems.push(
      ...read.problems.map((problem) => ({
        ...problem,
        file: `packages/${extension}/${problem.file}`,
      })),
    );
  }
  return result;
}
