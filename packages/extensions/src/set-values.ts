import type { PlanOperation } from "./plan";

/** The values of a `set`: JSON, by their path in the file. */
export type SetValues = Extract<PlanOperation, { op: "set" }>["values"];

/** What an author says to start a data file with, from the choices made when adding it. */
export type InitialValues = Record<
  string,
  (context: { settings: Record<string, unknown>; target: string }) => Partial<SetValues>
>;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * `values` written at their paths into the JSON text of a file (ADR 0112): a path that does not
 * exist yet is made, one that crosses something other than an object is refused. The file keeps
 * two spaces and a last line break, as the tool writes the data files.
 */
export type SetResult =
  | { content: string }
  | { code: "setNotJson" }
  | { code: "setCrossed"; key: string; at: string };

export function setValues(text: string, values: SetValues): SetResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { code: "setNotJson" };
  }
  if (!isObject(parsed)) {
    return { code: "setNotJson" };
  }
  const root = parsed;
  for (const [path, value] of Object.entries(values)) {
    const keys = path.split(".");
    const last = keys.pop() ?? path;
    let here: Record<string, unknown> = root;
    for (const key of keys) {
      const next = here[key] ?? {};
      if (!isObject(next)) return { code: "setCrossed", key, at: path };
      here[key] = next;
      here = next;
    }
    here[last] = value;
  }
  return { content: `${JSON.stringify(root, null, 2)}\n` };
}

/** The `set` operations an extension asks for one combination of its settings. */
export function initialOperations(
  initial: InitialValues | undefined,
  context: { settings: Record<string, unknown>; target: string },
): PlanOperation[] {
  return Object.entries(initial ?? {}).flatMap(([file, values]) => {
    // A value left undefined says "nothing for this path": `cond ? { a: 1 } : {}` types so.
    const written: SetValues = Object.fromEntries(
      Object.entries(values(context)).flatMap(([path, value]) =>
        value === undefined ? [] : [[path, value]],
      ),
    );
    return Object.keys(written).length === 0 ? [] : [{ op: "set" as const, file, values: written }];
  });
}

/** The file as the `set` operations of the plan start it, or nothing when none names it. */
export function startedWith(
  plan: { operations: readonly PlanOperation[] },
  path: string,
  text: string,
): SetResult | undefined {
  let content = text;
  let any = false;
  for (const each of plan.operations) {
    if (each.op !== "set" || each.file !== path) continue;
    const written = setValues(content, each.values);
    if (!("content" in written)) return written;
    content = written.content;
    any = true;
  }
  return any ? { content } : undefined;
}
