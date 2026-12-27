import type { Changes } from "./changes";
import { eventName, KEPT_IN_PACKAGE } from "./event-files";
import type { Extension } from "./extension";
import { placeIn, planRuns, setGone } from "./keep-runs";
import type { Lock, LockedExtension } from "./lock";
import { lockedWorkflows } from "./locked-parts";
import { messageText } from "./messages";
import { eventConstant } from "./node-names";
import type { Plan } from "./plan";

export type OldCodeInput = {
  extension: Extension;
  plan: Plan;
  lock: Lock;
  previous: LockedExtension | undefined;
  /** The files of the new version, by their path in the package. */
  files: readonly string[];
  /** What the install writes so far: the old code is added to it. */
  changes: Changes;
  /** The events the project has, with their code there. */
  eventsBefore: ReadonlyMap<string, { file: string; label: string; text: string | undefined }>;
  projectFile: (path: string) => string | undefined;
  headFile?: ((path: string) => string | undefined) | undefined;
  eventUsers?: ((constant: string) => readonly string[] | undefined) | undefined;
};

/**
 * What an update keeps of the version before it (ADR 0097): the code of the workflows whose runs under
 * way cannot go on with the new one, and the events the project still uses. Gives what the
 * lock says of them, the files kept and what to tell the person.
 */
export function keepOldCode(input: OldCodeInput) {
  const { extension, plan, lock, previous, changes, eventsBefore } = input;
  const slug = extension.key;
  const folder = `packages/${slug}`;
  const copied = new Set(input.files);
  const files: string[] = [];
  const warnings: string[] = [];
  // The runs under way go on with the new code, or the old one is kept for them.
  const runs = planRuns({
    previous,
    workflows: lockedWorkflows(plan),
    gone: lock.workflowVersions?.[slug],
    // What was kept before may be a draft of an update not committed yet.
    before: (path) =>
      (path.startsWith(KEPT_IN_PACKAGE) ? undefined : input.headFile?.(`${folder}/${path}`)) ??
      input.projectFile(`${folder}/${path}`),
    after: (path) => (copied.has(path) ? changes.get(`${folder}/${path}`) : undefined),
  });
  for (const { label, dropped } of runs.said) {
    warnings.push(
      messageText({
        code: dropped ? "workflowDropped" : "workflowKept",
        name: extension.name,
        version: extension.version,
        workflow: label,
      }),
    );
  }
  setGone(lock, slug, runs.gone);
  const usedByRuns = new Set(
    [...runs.shared].filter((path) => path.endsWith(".event.ts")).map(eventName),
  );

  // An event the new version no longer has: declared as long as the code of the project names it, or
  // its triggers would name nothing, and the runs it started could not read their input again.
  const events = plan.operations.flatMap((each) =>
    each.op === "event" ? [{ file: each.file, label: each.label }] : [],
  );
  const sent = new Set(events.map(({ file }) => eventName(file)));
  const movedToKept = new Set<string>();
  for (const [name, { file, label, text }] of eventsBefore) {
    if (sent.has(name) || text === undefined) continue;
    const users = input.eventUsers?.(eventConstant(slug, file));
    if (users?.length === 0 && !usedByRuns.has(name)) continue;
    const said = { name: extension.name, version: extension.version, event: name };
    const keptFile = `${KEPT_IN_PACKAGE}${name}.event.ts`;
    if (file !== keptFile) {
      changes.set(`${folder}/${keptFile}`, text);
      movedToKept.add(file);
      // Kept for the runs alone, it goes with their code: what is said of the workflow says it.
      if (users?.length !== 0) {
        warnings.push(
          messageText(
            users === undefined
              ? { code: "eventMaybeKept", ...said }
              : { code: "eventKept", ...said, files: users.join(", ") },
          ),
        );
      }
    }
    files.push(keptFile);
    events.push({ file: keptFile, label });
  }
  // The kept code imports the tables and the events of today, wherever this version put them.
  const keptFiles = runs.files(placeIn([...copied, ...events.map(({ file }) => file)]));
  for (const [path, text] of Object.entries(keptFiles)) {
    changes.set(`${folder}/${path}`, text);
    files.push(path);
  }
  return {
    events,
    workflows: runs.workflows,
    keptWorkflows: runs.kept,
    files,
    /** Where the events were in the package before they went to `kept/`. */
    movedToKept,
    warnings,
  };
}
