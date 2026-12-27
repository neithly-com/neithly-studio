import { cronOfEvery } from "@repo/extension-sdk/reading";

import { eventLabel, eventName, MAX_EVENT_KB } from "./event-files";
import type { LockedExtension } from "./lock";
import type { Plan, PlanOperation } from "./plan";
import { plannedWorkflows } from "./planned-workflows";
import { sizeProblem } from "./source-tokens";

/** What is written of one extension: its plan, and what the project has of it already. */
type Written = {
  plan: Pick<Plan, "operations">;
  /** The name of an extension written along with the one asked for, null for that one. */
  extension: string | null;
  before?: Pick<LockedExtension, "workflows"> | undefined;
};

function startsOfOne({ plan: { operations }, extension, before }: Written) {
  const events = operations.flatMap((each) =>
    each.op === "event" ? [{ file: each.file, label: each.label, extension }] : [],
  );
  const labels = new Map(events.map(({ file, label }) => [eventName(file), label]));
  const had = new Set(before?.workflows?.map((each) => each.file));
  const workflows = operations.flatMap((each) => {
    if (each.op !== "workflow") return [];
    const { file, label, on, every, timezone = "UTC" } = each;
    const cron = every === undefined ? undefined : cronOfEvery(every);
    return [
      {
        file,
        label,
        extension,
        event: on === undefined ? null : (labels.get(on) ?? on),
        schedule: cron === undefined ? null : { cron, timezone },
        added: !had.has(file),
      },
    ];
  });
  return { events, workflows };
}

/**
 * The events and the workflows of all that is written, with what starts each workflow: the text of
 * its event, or its time as cron says it, UTC unless its author gave a time zone. Whoever adds the
 * extension reads it before anything is written (ADR 0097).
 */
export function startsOf(written: readonly Written[]) {
  const each = written.map(startsOfOne);
  return {
    events: each.flatMap(({ events }) => events),
    workflows: each.flatMap(({ workflows }) => workflows),
  };
}

/**
 * Where a plan says of an event or a workflow something else than its file, which is what the
 * application runs: `startsOf` would tell the person what does not happen.
 */
export function startProblems(
  { operations }: Pick<Plan, "operations">,
  read: (path: string) => string | undefined,
): string[] {
  const events = operations.flatMap((each) => (each.op === "event" ? [each.file] : []));
  return operations.flatMap((each) => {
    if (each.op !== "event" && each.op !== "workflow") return [];
    const { file } = each;
    const text = read(file) ?? "";
    const size = each.op === "event" && sizeProblem(file, text, MAX_EVENT_KB, "an event");
    if (size) return [size];
    const problems: string[] = [];
    const same =
      each.op === "event"
        ? eventLabel(text) === each.label
        : plannedWorkflows([file], events, { [file]: text }, problems).some((said) =>
            sameStart(said, each),
          );
    if (problems.length > 0) return problems;
    return same ? [] : [`${file} does not say what the plan says of it: build the plans again`];
  });
}

const START = ["label", "on", "every", "timezone"] as const;

function sameStart(said: PlanOperation, planned: Extract<PlanOperation, { op: "workflow" }>) {
  return said.op === "workflow" && START.every((name) => said[name] === planned[name]);
}
