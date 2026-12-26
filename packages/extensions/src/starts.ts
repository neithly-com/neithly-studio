import { cronOfEvery } from "@repo/extension-sdk/reading";

import { eventName } from "./event-files";
import type { Plan } from "./plan";

/**
 * The events and the workflows of a plan, with what starts each workflow: the text of its event, or its
 * time as cron says it, UTC unless its author gave a time zone. Whoever adds the extension reads it before
 * anything is written (ADR 0097).
 */
export function startsOf({ operations }: Pick<Plan, "operations">) {
  const events = operations.flatMap((each) =>
    each.op === "event" ? [{ file: each.file, label: each.label }] : [],
  );
  const workflows = operations.flatMap((each) => {
    if (each.op !== "workflow") return [];
    const { file, label, on, every, timezone = "UTC" } = each;
    const cron = every === undefined ? undefined : cronOfEvery(every);
    return [
      {
        file,
        label,
        event:
          on === undefined
            ? null
            : (events.find((event) => eventName(event.file) === on)?.label ?? on),
        schedule: cron === undefined ? null : { cron, timezone },
      },
    ];
  });
  return { events, workflows };
}
