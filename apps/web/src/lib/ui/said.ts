import type { SaidSummary } from "@repo/schemas";

import { i18n } from "#src/i18n/i18n";

/**
 * What the server says of the code, in the language shown. A server newer than the console may
 * have a sentence it does not know: it stays in English.
 */
export function saidText(said: SaidSummary & { reasons?: SaidSummary[] }): string {
  const key = `code:${said.key}`;
  if (!i18n.exists(key)) return said.message;
  const values = {
    ...said.values,
    ...(said.reasons ? { reasons: said.reasons.map(saidText).join(", ") } : {}),
  };
  // The keys come from the server: TypeScript knows none of them here.
  return i18n.t(key as "code:change.trigger", values);
}

/** A message of the list of problems said in parts: what happens, why, what to do, the detail. */
export interface SaidParts {
  title: string;
  body: string;
  hint?: string | undefined;
  detail?: string | undefined;
}

/**
 * The parts of a message written for them (`editor:parts.<key>`), in the language shown, or
 * nothing for a message that is one sentence. The sentence stays what the MCP and the CLI read.
 */
export function partsOf(said: Pick<SaidSummary, "key" | "values">): SaidParts | undefined {
  // A problem from an older server has no key: it is one sentence.
  if (typeof said.key !== "string" || !said.key.startsWith("problem.")) return undefined;
  const base = `editor:parts.${said.key.slice("problem.".length)}`;
  if (!i18n.exists(`${base}.title`)) return undefined;
  const part = (name: string) =>
    i18n.exists(`${base}.${name}`)
      ? // The keys come from the server: TypeScript knows none of them here.
        i18n.t(`${base}.${name}` as "common:words.error", said.values ?? {})
      : undefined;
  return { title: part("title")!, body: part("body")!, hint: part("hint"), detail: part("detail") };
}
