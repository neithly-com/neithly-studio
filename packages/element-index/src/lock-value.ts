import { IDENTIFIER } from "./edit-writer";
import { inputOf, turnFields } from "./one-at-a-time";
import type { WorkflowIn } from "./read-file";
import { namesAt } from "./scope";
import { walkOutline } from "./workflow";

// What a new « Wait for its turn » waits on before anyone chose: a value the code has where the
// part goes, so that it compiles as added (G26). `input.id` was written whether `run` had it or not.

/** `equipment_id` and `equipmentId` are ids of `equipments`. */
const scopeOf = (field: string) => {
  const stem = field.replace(/^.*\./, "").replace(/_id$|Id$/, "");
  return stem !== "id" && IDENTIFIER.test(stem) ? `${stem}s` : "items";
};

/** The row a step read before `at`, kept under a name: one that is sure to be there, or not. */
function rowRead(workflow: WorkflowIn, text: string, at: number) {
  const known = new Set(namesAt(text, at).map(({ name }) => name));
  let sure: { scope: string; value: string } | undefined;
  let maybe: { scope: string; value: string } | undefined;
  walkOutline(workflow.indexed.outline, (node) => {
    if (node.kind !== "step" || node.database?.operation !== "read" || node.at.to > at) return;
    const { kept, noRow, table } = node.database;
    // A read that leaves the id out gives none to wait on.
    if (kept !== undefined && !(Array.isArray(kept) && kept.includes("id"))) return;
    // The part starts at the call: `const parcel = await ` is before it.
    const before = text.slice(Math.max(0, node.at.from - 200), node.at.from);
    const name = /(?:const|let)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:await\s+)?$/.exec(before)?.[1];
    if (!name || !known.has(name)) return;
    const scope = table.local.replace(/Table$/, "");
    if (noRow) sure = { scope, value: `${name}.id` };
    else maybe = { scope, value: `${name}?.id ?? "none"` };
  });
  return { sure, maybe };
}

/** The scope and the value of a lock added at `at`. */
export function lockDefault(workflow: WorkflowIn, text: string, at: number) {
  const { sure, maybe } = rowRead(workflow, text, at);
  if (sure) return sure;
  const fields = turnFields(inputOf(workflow.indexed, []));
  const field = fields.find((path) => /(^|_)id$|Id$/.test(path)) ?? fields[0];
  if (field !== undefined) {
    const known = new Set(namesAt(text, at).map(({ name }) => name));
    if (known.has("input")) return { scope: scopeOf(field), value: `input.${field}` };
    // `run({ item_id })` takes the field out of the input.
    if (known.has(field)) return { scope: scopeOf(field), value: field };
  }
  // An input typed in the signature has no schema to read: an id the code already takes from it.
  const used = /\binput\.((?:\w+_)?id|\w+Id)\b/.exec(text)?.[1];
  if (used !== undefined && namesAt(text, at).some(({ name }) => name === "input")) {
    return { scope: scopeOf(used), value: `input.${used}` };
  }
  // With nothing to tell two requests apart, all of them wait for each other.
  return maybe ?? { scope: "items", value: '"all"' };
}
