import type {
  Answer,
  Complete,
  ExpressionItem,
} from "#src/components/organigram/expression-completion";

// What a check typed over `value` proposes (R24): `value` itself where a word starts, then, after
// `value.`, the members it has. No TypeScript is asked: the checks of a table, of a field or of a
// schema see one name, and the fields or the members of its type are all there is to propose.

/** What a value of a field type has that a check reads, after `value.`. */
const MEMBERS: Record<string, readonly string[]> = {
  text: [
    "length",
    "startsWith",
    "endsWith",
    "includes",
    "match",
    "trim",
    "toLowerCase",
    "toUpperCase",
  ],
  date: ["getTime", "toISOString"],
};
const ARRAY_MEMBERS = ["length", "includes", "some", "every", "filter", "map"];

/** The members of a value of that type, as a field says it; none for a type that has no use of one. */
export function membersOfType(type: string, array: boolean | undefined): readonly string[] {
  return array ? ARRAY_MEMBERS : (MEMBERS[type] ?? []);
}

/**
 * The completion of a check over `value`: `value` at the start of a word, and `members` after
 * `value.`: the fields of the schema or the columns of the table, or what the type of a field has.
 */
export function completeValue(members: readonly string[]): Complete {
  return async ({ typed, caret }): Promise<Answer> => {
    const before = typed.slice(0, caret);
    const item = (label: string, from: number): ExpressionItem => ({
      label,
      insert: label,
      from,
      to: caret,
      filter: label,
    });
    const member = /\bvalue\.([A-Za-z0-9_]*)$/.exec(before);
    if (member) {
      const start = caret - member[1]!.length;
      return {
        status: "ready",
        start,
        items: members.map((name) => item(name, start)),
        incomplete: false,
      };
    }
    // A word on its own: not the member of something else (`other.va`).
    const word = /[A-Za-z_]\w*$/.exec(before)?.[0] ?? "";
    const start = caret - word.length;
    const memberOfOther = before.slice(0, start).trimEnd().endsWith(".");
    return {
      status: "ready",
      start,
      items: !memberOfOther && "value".startsWith(word) ? [item("value", start)] : [],
      incomplete: false,
    };
  };
}

/** A check as its body: `(value) => value.end > value.start` shows `value.end > value.start`. */
export function bodyOfCheck(check: string): string | undefined {
  const match = /^\(?\s*value\s*\)?\s*=>\s*([\s\S]+)$/.exec(check.trim());
  return match?.[1]?.trim();
}

/** The check a body is written as: the function of `value` that returns it. */
export const checkOfBody = (body: string) => `(value) => ${body.trim()}`;
