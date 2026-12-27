import { eventName } from "./event-files";
import type { PlanOperation } from "./plan";
import { readWorkflow } from "./workflow-files";

/**
 * What a plan does for the workflow `paths` of an extension, whose `copied` files go in the project.
 * What is wrong with them is added to `problems`.
 */
export function plannedWorkflows(
  paths: readonly string[],
  copied: readonly string[],
  files: Readonly<Record<string, string>>,
  problems: string[],
) {
  const operations: PlanOperation[] = [];
  for (const file of paths) {
    const { label, start, problems: found } = readWorkflow(file, files[file] ?? "");
    problems.push(...found);
    if (label === undefined || start === undefined) continue;
    if (!("on" in start)) operations.push({ op: "workflow", file, label, ...start });
    else if (copied.includes(start.on)) {
      operations.push({ op: "workflow", file, label, on: eventName(start.on) });
    } else problems.push(`${file}: it starts on ${start.on}, which is not among its files`);
  }
  return operations;
}
