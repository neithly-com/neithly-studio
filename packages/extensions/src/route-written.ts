import { CODE_TOKENS, isComment } from "./code-text";

export type RouteAccess = "public" | "key" | "user";
type RateLimit = { requests: number; seconds: number };

const SECONDS: Readonly<Record<string, number>> = { sec: 1, min: 60, hour: 3600, day: 86_400 };

/**
 * What each key of the first object from `start` is given, as tokens. A value a spread may change
 * is not known, so only the keys after the last spread are there, and of a key said twice, the last.
 */
function valuesOf(tokens: readonly string[], start = 0) {
  const values = new Map<string, string[]>();
  const open = tokens.indexOf("{", start);
  if (open === -1) return values;
  let depth = 0;
  let entry: string[] = [];
  for (const token of tokens.slice(open + 1)) {
    if (/^[)\]}]$/.test(token)) depth -= 1;
    if (depth < 0 || (depth === 0 && token === ",")) {
      const [key = "", colon, ...value] = entry;
      if (key === ".") values.clear();
      else values.set(key.replace(/^(["'])(.*)\1$/, "$2"), colon === ":" ? value : []);
      entry = [];
      if (depth < 0) break;
      continue;
    }
    entry.push(token);
    if (/^[([{]$/.test(token)) depth += 1;
  }
  return values;
}

/** The text a value is, alone: neither a constant nor a computed one. */
const textIn = (value: readonly string[] = []) =>
  value.length === 1 ? /^(["'`])([^"'`$\\]*)\1$/.exec(value[0] ?? "")?.[2] : undefined;

/** `limit: "10/min"` of a short route, `rateLimit: { requests: 10, seconds: 60 }` of a long one. */
function limitIn(values: ReadonlyMap<string, string[]>): RateLimit | null {
  const [, requests = "", window = ""] =
    /^(\d+)\/(\w+)$/.exec(textIn(values.get("limit")) ?? "") ?? [];
  const seconds = SECONDS[window];
  if (seconds !== undefined) return { requests: Number(requests), seconds };
  const long = values.get("rateLimit") ?? [];
  if (long[0] !== "{") return null;
  const inside = valuesOf(long);
  const numberOf = (key: string) => Number(inside.get(key)?.join(""));
  const read = { requests: numberOf("requests"), seconds: numberOf("seconds") };
  return read.requests > 0 && read.seconds > 0 ? read : null;
}

/**
 * Who may call a route and its limit as its author wrote them, read in its file without running it:
 * null for what is not written in a word (`{ role }`, a constant).
 */
export function routeWritten(text: string): {
  access: RouteAccess | null;
  rateLimit: RateLimit | null;
} {
  const tokens = [...text.matchAll(CODE_TOKENS)]
    .map(([token]) => token)
    .filter((token) => !isComment(token) && token.trim() !== "");
  const call = tokens.findIndex(
    (token, at) =>
      (token === "defineRoute" && tokens[at + 1] === "(") ||
      (token === "route" && tokens[at + 1] === "." && tokens[at + 3] === "("),
  );
  if (call === -1) return { access: null, rateLimit: null };
  const values = valuesOf(tokens, call);
  const access = textIn(values.get("access"));
  return {
    access: access === "public" || access === "key" || access === "user" ? access : null,
    rateLimit: limitIn(values),
  };
}
