import { CODE_TOKENS, isComment } from "./code-text";

export type RouteAccess = "public" | "key" | "user";
type RateLimit = { requests: number; seconds: number };

const SECONDS: Readonly<Record<string, number>> = { sec: 1, min: 60, hour: 3600, day: 86_400 };

/**
 * What each key of the object that opens at `open` is given, as tokens: none when none opens there. A value a spread may change
 * is not known, so only the keys after the last spread are there, and of a key said twice, the last.
 */
function valuesOf(tokens: readonly string[], open: number) {
  const values = new Map<string, string[]>();
  if (tokens[open] !== "{") return values;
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

/** The text a value is, alone or `as const`: neither a constant nor a computed one. */
const textIn = ([text = "", ...rest]: readonly string[] = []) =>
  rest.length === 0 || rest.join(" ") === "as const"
    ? /^(["'`])([^"'`$\\]*)\1$/.exec(text)?.[2]
    : undefined;

/** `limit: "10/min"` of a short route, `rateLimit: { requests: 10, seconds: 60 }` of a long one. */
function limitIn(values: ReadonlyMap<string, string[]>): RateLimit | null {
  const [, requests = "", window = ""] =
    /^(\d+)\/(\w+)$/.exec(textIn(values.get("limit")) ?? "") ?? [];
  const seconds = SECONDS[window];
  if (seconds !== undefined) return { requests: Number(requests), seconds };
  const long = values.get("rateLimit") ?? [];
  const inside = valuesOf(long, 0);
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
  const isShort = (at: number) =>
    tokens[at] === "route" &&
    tokens[at + 1] === "." &&
    /^(?:get|post|put|patch|delete)$/.test(tokens[at + 2] ?? "") &&
    tokens[at + 3] === "(";
  // The first of the file is its route: one after it is in its handler.
  const call = tokens.findIndex(
    (token, at) => (token === "defineRoute" && tokens[at + 1] === "(") || isShort(at),
  );
  // Its options are an argument of their own: `defineRoute({`, `route.get(path, {`.
  const values = isShort(call)
    ? valuesOf(tokens, tokens[call + 5] === "," ? call + 6 : -1)
    : valuesOf(tokens, call === -1 ? -1 : call + 2);
  const access = textIn(values.get("access"));
  return {
    access: access === "public" || access === "key" || access === "user" ? access : null,
    rateLimit: limitIn(values),
  };
}
