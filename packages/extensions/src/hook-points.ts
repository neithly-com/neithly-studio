import { APP_KINDS, type HookPoint, PROJECT_HOOK_POINTS } from "./index";
import type { Plan, PlanOperation } from "./plan";

/** The operations that link nothing: they copy files, or fill a list of the project. */
const UNLINKED = ["files", "dependency", "env"] as const;
type Linked = Exclude<PlanOperation, { op: (typeof UNLINKED)[number] }>;

const isLinked = (operation: PlanOperation): operation is Linked =>
  !(UNLINKED as readonly string[]).includes(operation.op);

const takes = (point: HookPoint, operation: Linked) =>
  point.operation === operation.op &&
  (operation.op !== "provider" || point.provider === operation.kind);

/** An operation as its author knows it. */
function named(operation: Linked) {
  if (operation.op === "hook") return `the hook ${operation.at}`;
  if (operation.op === "provider") return `a provider of the kind ${operation.kind}`;
  return `the ${operation.op} ${operation.file}`;
}

/**
 * What a plan would plug where an application of `kind` has no hook point (ADR 0076), one line each:
 * an operation is applied or refused, never ignored. `where` names the application in the message.
 */
export function missingHookPoints(plan: Plan, kind: string, where: string): string[] {
  const points = [
    ...PROJECT_HOOK_POINTS,
    ...(APP_KINDS.find((each) => each.id === kind)?.hookPoints ?? []),
  ];
  const problems = plan.operations.flatMap((operation) =>
    !isLinked(operation) || points.some((point) => takes(point, operation))
      ? []
      : [`${where} has no hook point for ${named(operation)}`],
  );
  return [...new Set(problems)];
}
