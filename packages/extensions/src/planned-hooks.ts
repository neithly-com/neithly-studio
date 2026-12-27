import { type ActionText, actionProblems, PERSON_ACTION_POINT, readAction } from "./action-files";
import { HOOK_POINT, type PlanOperation } from "./plan";
import { given, ownKeys } from "./written-keys";

/** The point of what an extension knows of a person: a line each, so one hook each. */
const PERSON_STATUS_POINT = "api.person-status@1";

/** The hook point each function of `hook` is for. */
const SHORT_HOOKS: Record<string, string | undefined> = {
  beforeRequest: "api.request@1",
  personCreated: "api.person-created@1",
  personStatus: PERSON_STATUS_POINT,
  nestModule: "nestjs.imports@1",
};

/**
 * What `export default hook.beforeRequest({ order: "first" }, …)` says: its point, and the object of
 * its own keys, the one the call is given (not what its handler holds).
 */
function shortHook(text: string) {
  const call = /\bexport\s+default\s+hook\s*\.\s*(\w+)\s*\(/.exec(text);
  if (!call) return undefined;
  // A handler as the only argument is no options object: its body would be read as one.
  const rest = text.slice(call.index + call[0].length);
  const options = call[1] === "nestModule" || /^\s*\{/.test(rest);
  return { at: SHORT_HOOKS[call[1] ?? ""], own: options ? ownKeys(text, call[0]) : "" };
}

/**
 * What an extension plugs into the hook points of an application: its `*.hook.ts`, and its `*.action.ts`,
 * the actions on a person (ADR 0100), which take a point of their own.
 */
export function plannedHooks(
  copied: readonly string[],
  files: Readonly<Record<string, string>>,
  problems: string[],
): PlanOperation[] {
  const operations: PlanOperation[] = [];
  const text = (file: string) => files[file] ?? "";
  for (const file of copied.filter((path) => path.endsWith(".hook.ts"))) {
    const short = shortHook(text(file));
    const own = short ? short.own : ownKeys(text(file), "defineHook(");
    const at = short ? short.at : given(own, "at");
    const order = given(own, "order");
    if (at === undefined || !HOOK_POINT.test(at)) {
      problems.push(`${file}: its hook point is not written as a string, as nestjs.imports@1`);
    } else {
      operations.push({
        op: "hook",
        at,
        file,
        ...(order === "first" || order === "last" ? { order } : {}),
      });
    }
  }
  const statuses = operations.flatMap((each) =>
    each.op === "hook" && each.at === PERSON_STATUS_POINT ? [each.file] : [],
  );
  for (const file of statuses.slice(1)) {
    problems.push(`${file}: ${statuses[0]} says already what the extension knows of a person`);
  }
  const actions: ActionText[] = copied
    .filter((path) => path.endsWith(".action.ts"))
    .map((file) => readAction(file, text(file)));
  problems.push(...actionProblems(actions));
  for (const { file } of actions) operations.push({ op: "hook", at: PERSON_ACTION_POINT, file });
  return operations;
}
