/**
 * Prunes the cache of turbo before the CI saves it (`.github/workflows/ci.yml`): each job restores
 * its last cache, runs, and saves it again, so the entries of every past commit would pile up.
 * Only those that the runs of this job read or wrote are kept: the run summaries
 * (`TURBO_RUN_SUMMARY`) name them by the hash of their task.
 */
import { existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";

/** The entries of the cache that no run used: `<hash>.tar.zst`, `<hash>-meta.json`, … */
export function unused(entries: readonly string[], used: ReadonlySet<string>) {
  return entries.filter((entry) => !used.has(entry.split(/[-.]/, 1)[0]!));
}

/** The hashes of the tasks that a run summary lists. */
export function hashesOf(summary: string) {
  const { tasks } = JSON.parse(summary) as { tasks: { hash: string }[] };
  return tasks.map((task) => task.hash);
}

function main() {
  const root = process.argv[2] ?? ".turbo";
  const runs = join(root, "runs");
  const cache = join(root, "cache");
  if (!existsSync(cache)) return;
  const used = new Set<string>();
  for (const run of existsSync(runs) ? readdirSync(runs) : []) {
    for (const hash of hashesOf(readFileSync(join(runs, run), "utf8"))) used.add(hash);
  }
  const entries = readdirSync(cache);
  const removed = unused(entries, used);
  for (const entry of removed) rmSync(join(cache, entry));
  console.log(
    `Kept ${entries.length - removed.length} entries of the cache, removed ${removed.length}.`,
  );
}

if (import.meta.main) {
  main();
}
