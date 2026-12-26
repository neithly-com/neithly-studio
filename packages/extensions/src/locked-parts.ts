import type { LockedExtension } from "./lock";
import type { Plan } from "./plan";

/** The workflows a plan brings, as the lock says them. */
export const lockedWorkflows = ({ operations }: Plan) =>
  operations.flatMap((each): NonNullable<LockedExtension["workflows"]> => {
    if (each.op !== "workflow") return [];
    const { file, label, every } = each;
    return [{ file, label, ...(every === undefined ? {} : { scheduled: true }) }];
  });

/** The parts of a plan the lock says only when the extension has some. */
export function lockedParts(plan: Plan) {
  const hooks = plan.operations.flatMap((each) =>
    each.op === "hook"
      ? [{ at: each.at, file: each.file, ...(each.order ? { order: each.order } : {}) }]
      : [],
  );
  const checks = plan.operations.flatMap((each) =>
    each.op === "check" ? [{ file: each.file }] : [],
  );
  const calls = plan.operations.flatMap((each) => (each.op === "call" ? [each.workflow] : []));
  return {
    ...(hooks.length > 0 ? { hooks } : {}),
    ...(checks.length > 0 ? { checks } : {}),
    ...(calls.length > 0 ? { calls } : {}),
  };
}
