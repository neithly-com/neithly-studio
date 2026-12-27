import { indexProject, type ProjectIndex } from "@repo/element-index";

import { apartPath, runApart } from "#src/apart";

type Files = { path: string; text: string }[];

/** How long an index may take in a process apart before the executor goes without it. */
export const INDEX_TIMEOUT_MS = 10_000;

const WORKER = apartPath("index-worker");

/**
 * Indexes files: in a process apart where the executor is bundled (its main thread then only
 * copies the files and the index, a few milliseconds, instead of seconds of computation), and in
 * its own process from the sources, as in the tests and in `nest start`, where the worker could
 * not import the packages of the monorepo. undefined when the process apart ran out of time.
 */
export async function runIndex(
  files: Files,
  timeoutMs = INDEX_TIMEOUT_MS,
  worker = WORKER,
): Promise<ProjectIndex | undefined> {
  return worker.bundled
    ? runApart<ProjectIndex>(worker.path, files, timeoutMs)
    : indexProject(files);
}
