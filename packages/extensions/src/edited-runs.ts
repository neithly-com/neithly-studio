import { type Change, Changes, lockSource, saveLock } from "./changes";
import { placeIn, planRuns } from "./keep-runs";
import { readLock } from "./lock";
import { LOCKED_KIND, SOCKETS } from "./sockets";
import { workflowName } from "./workflow-files";

export type EditInput = {
  /** A file of the project at the head of the branch, then as the commit will leave it. */
  headFile: (path: string) => string | undefined;
  projectFile: (path: string) => string | undefined;
};

/**
 * What a commit of files edited by hand writes with them, a conflict of an update solved there
 * included: the version of each workflow of an extension whose runs under way cannot go on with
 * its new code, and the old code kept for them (ADR 0097). An update of the same commit has set its own.
 */
export function planEditedRuns({ headFile, projectFile }: EditInput): Change[] {
  const changes = new Changes(projectFile);
  const lock = readLock(lockSource(projectFile));
  const head = readLock(lockSource(headFile));
  const apps = new Set<string>();
  for (const [slug, locked] of Object.entries(lock.extensions)) {
    const folder = `packages/${slug}`;
    const were = new Map(
      (head.extensions[slug]?.workflows ?? []).map((each) => [workflowName(each.file), each]),
    );
    // Those the commit left at the version they had.
    const pairs = (locked.workflows ?? []).flatMap((is) => {
      const was = were.get(workflowName(is.file));
      return was && was.version === is.version ? [{ was, is }] : [];
    });
    if (pairs.length === 0) continue;
    const runs = planRuns({
      previous: { workflows: pairs.map(({ was }) => was) },
      workflows: pairs.map(({ is }) => is),
      gone: undefined,
      before: (path) => headFile(`${folder}/${path}`),
      after: (path) => projectFile(`${folder}/${path}`),
    });
    if (runs.kept.length === 0) continue;
    const keptFiles = runs.files(placeIn(locked.files));
    for (const [path, text] of Object.entries(keptFiles)) changes.set(`${folder}/${path}`, text);
    const numbered = new Map(runs.workflows.map((each) => [each.file, each]));
    locked.workflows = locked.workflows?.map((each) => numbered.get(each.file) ?? each);
    locked.keptWorkflows = [...(locked.keptWorkflows ?? []), ...runs.kept];
    locked.files = [...new Set([...locked.files, ...Object.keys(keptFiles)])];
    for (const app of locked.apps) apps.add(app);
  }
  if (apps.size === 0) return [];
  saveLock(changes, projectFile, lock);
  for (const app of apps) {
    const written = SOCKETS[LOCKED_KIND]?.(lock, app, (path) => changes.get(path));
    for (const file of written?.files ?? []) changes.set(file.path, file.content);
  }
  return changes.list();
}
