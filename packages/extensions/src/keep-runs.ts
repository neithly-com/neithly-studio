import type { Lock, LockedExtension } from "./lock";
import { workflowName } from "./workflow-files";
import {
  filesOfWorkflow,
  keptCode,
  keptFolder,
  type ReadFile,
  sameRun,
  sharedBy,
  withShared,
} from "./workflow-versions";

/**
 * The versions of the workflows of an extension as its code changes in a project (ADR 0097): a run
 * ends with the code it started with. The tool sets the numbers, in the lock, and keeps the old
 * code in the package, never the author: a project may skip versions, and may have edited its files.
 */

type Workflow = NonNullable<LockedExtension["workflows"]>[number];
type KeptWorkflow = NonNullable<LockedExtension["keptWorkflows"]>[number];
type Runs = Pick<LockedExtension, "workflows" | "keptWorkflows"> & { files?: readonly string[] };
type Numbers = Readonly<Record<string, number>>;

/** The last number each workflow of an extension took, `gone` being those of a former install. */
export function lastNumbers(locked: Runs | undefined, gone: Numbers = {}): Record<string, number> {
  const last = new Map(Object.entries(gone));
  const raise = (name: string, version: number) =>
    last.set(name, Math.max(last.get(name) ?? 0, version));
  for (const { file, version = 1 } of locked?.workflows ?? []) raise(workflowName(file), version);
  for (const { name, version } of locked?.keptWorkflows ?? []) raise(name, version);
  return Object.fromEntries(last);
}

export type KeepInput = {
  previous: Runs | undefined;
  /** The workflows of the new code, their versions still to be said. */
  workflows: readonly Workflow[];
  /** The numbers of the workflows the project no longer has. */
  gone: Numbers | undefined;
  /** The files of the package, as the project has them, then as it will. */
  before: ReadFile;
  after: ReadFile;
};

/** Which versions the workflows take, and the code to keep for the runs under way. */
export function planRuns({ previous, workflows, gone, before, after }: KeepInput) {
  const last = lastNumbers(previous, gone);
  const was = new Map((previous?.workflows ?? []).map((each) => [workflowName(each.file), each]));
  // One whose code a person removed once its runs were over is not brought back.
  const still = (previous?.keptWorkflows ?? []).filter(({ file }) => before(file) !== undefined);
  const added: (KeptWorkflow & { from: string })[] = [];
  const keep = ({ file, label, version = 1 }: Workflow) => {
    if (before(file) === undefined) return;
    const name = workflowName(file);
    const kept = `${keptFolder(name, version)}/${file}`;
    added.push({ name, version, file: kept, label, from: file });
  };
  const numbered = workflows.map((workflow): Workflow => {
    const name = workflowName(workflow.file);
    const old = was.get(name);
    let version = (last[name] ?? 0) + 1;
    if (old && sameRun(old.file, before, after, workflow.file)) version = old.version ?? 1;
    else if (old) keep(old);
    return { ...workflow, ...(version > 1 ? { version } : {}) };
  });
  const names = new Set(workflows.map(({ file }) => workflowName(file)));
  const dropped = [...was].filter(([name]) => !names.has(name));
  for (const [, old] of dropped) keep(old);

  const stillFiles = (previous?.files ?? []).filter((path) =>
    still.some(({ name, version }) => path.startsWith(`${keptFolder(name, version)}/`)),
  );
  return {
    workflows: numbered,
    kept: [
      ...still,
      ...added.map(({ name, version, file, label }) => ({ name, version, file, label })),
    ],
    /** Those whose code is kept by this change, and whether the new code still has them. */
    said: added.map(({ name, label }) => ({ label, dropped: !names.has(name) })),
    /** The number each workflow the new code lacks had last: it goes on from there if it comes back. */
    gone: Object.fromEntries(Object.entries(last).filter(([name]) => !names.has(name))),
    /** The tables and the events the kept code imports, by their path in the package today. */
    shared: new Set([
      ...stillFiles.flatMap((path) => sharedBy(path, before(path) ?? "", before)),
      ...added.flatMap(({ from }) =>
        filesOfWorkflow(from, before).flatMap((path) => sharedBy(path, before(path) ?? "", before)),
      ),
    ]),
    /** The files of the kept code, `placeOf` saying where each table and event of the package is now. */
    files: (placeOf: (path: string) => string): Record<string, string> => ({
      ...Object.fromEntries(
        stillFiles.map((path) => [
          path,
          withShared(before(path) ?? "", path, path, before, placeOf),
        ]),
      ),
      ...Object.assign(
        {},
        ...added.map(({ from, name, version }) =>
          keptCode(from, keptFolder(name, version), before, placeOf),
        ),
      ),
    }),
  };
}

/** Where a table or an event of a package is now among its `files`: known by its name in its folder. */
export function placeIn(files: readonly string[]) {
  const nameIn = (path: string) => path.slice(path.lastIndexOf("/") + 1);
  return (path: string) =>
    files.includes(path)
      ? path
      : (files.find(
          (each) => !/^kept\/[^/]+\.v\d+\//.test(each) && nameIn(each) === nameIn(path),
        ) ?? path);
}

/** The last numbers of the workflows of `slug` the project no longer has, in place of those said before. */
export function setGone(lock: Lock, slug: string, gone: Record<string, number>) {
  const { [slug]: _, ...others } = lock.workflowVersions ?? {};
  const next = Object.keys(gone).length > 0 ? { ...others, [slug]: gone } : others;
  if (Object.keys(next).length > 0) lock.workflowVersions = next;
  else delete lock.workflowVersions;
}
