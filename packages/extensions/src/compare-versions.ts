import { brokenEvent, eventName } from "./event-files";
import { stepsOf, workflowName } from "./workflow-files";

/** The files of an extension that end so, by the name each is known by. */
const byName = (
  files: Readonly<Record<string, string>>,
  suffix: string,
  nameOf: (file: string) => string,
) =>
  new Map(
    Object.keys(files)
      .filter((path) => path.startsWith("src/") && path.endsWith(suffix))
      .map((path) => [nameOf(path), path]),
  );

/** The steps gone and those come in the same place, between two that stayed. */
function renamedSteps(before: readonly string[], after: readonly string[]) {
  const stay = new Set(before).intersection(new Set(after));
  const gaps = (keys: readonly string[]) => {
    let gap: string[] = [];
    const found = [gap];
    for (const key of keys) {
      if (stay.has(key)) found.push((gap = []));
      else gap.push(key);
    }
    return found;
  };
  const come = gaps(after);
  return gaps(before).flatMap((gone, index) => {
    const here = come[index] ?? [];
    if (gone.length !== here.length) return [];
    return gone.flatMap((was, place) => {
      const is = here[place];
      return is === undefined ? [] : [{ was, is }];
    });
  });
}

/**
 * What a version changes of the one before it (ADR 0097). `problems`: an event that
 * runs and projects read as it was, which the tool refuses to install. `notices`: what is safe, since
 * the tool keeps the old code for the runs under way, and is often not meant.
 */
export function compareVersions(
  before: Readonly<Record<string, string>>,
  after: Readonly<Record<string, string>>,
): { problems: string[]; notices: string[] } {
  const problems: string[] = [];
  const notices: string[] = [];
  const events = byName(after, ".event.ts", eventName);
  for (const [name, path] of byName(before, ".event.ts", eventName)) {
    const now = events.get(name);
    const field = now && brokenEvent(before[path] ?? "", after[now] ?? "");
    if (field === undefined) continue;
    problems.push(
      `${now}: it changes ${field === "content" ? "what the event carries" : field} since the version before, and an event only gains optional fields: write a new event in a new file`,
    );
  }
  const workflows = byName(after, ".workflow.ts", workflowName);
  for (const [name, path] of byName(before, ".workflow.ts", workflowName)) {
    const now = workflows.get(name);
    if (now === undefined) {
      notices.push(
        `${path}: it is gone since the version before: a workflow is named by its file, so its runs under way end with the old code, and one renamed starts anew`,
      );
      continue;
    }
    const steps = stepsOf(after[now] ?? "");
    const keys = (text: string) => [...stepsOf(text).keys()];
    for (const { was, is } of renamedSteps(keys(before[path] ?? ""), keys(after[now] ?? ""))) {
      notices.push(
        `${now}: the step ${was} is now ${is}. If only its text changed, keep its key: step("${steps.get(is)}", …, { key: "${was}" })`,
      );
    }
  }
  return { problems, notices };
}
