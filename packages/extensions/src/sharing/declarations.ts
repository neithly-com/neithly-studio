import { CODE_TOKENS, isComment } from "../code-text";

export type Declaration = { name: string; signature: string; exported: boolean; type: boolean };

const OPEN = new Set(["(", "[", "{"]);
const CLOSE = new Set([")", "]", "}"]);
const TYPES = new Set(["type", "interface", "class", "enum", "namespace"]);
const VALUES = new Set(["const", "let", "var"]);
/** A line that starts with one of these, after a value, starts a declaration: no `;` is needed. */
const STARTS = new Set(
  "export import const let var function async class type interface enum declare abstract namespace".split(
    " ",
  ),
);
/** After these a line goes on, whatever it starts with. */
const GOES_ON =
  /^(?:[=|&,:?(<[{.+\-*/]|=>|[=!]==?|[<>]=|extends|keyof|typeof|await|new|export|default|async|declare|abstract)$/;
/** After these a `{` opens a type: after anything else, the body of the function. */
const BEFORE_TYPE = new Set([":", "|", "&", "=>", "<", ",", "?", "extends", "is", "keyof", "("]);

/** The declarations at the top of a file, each as others see it: a function without its body. */
export function declarationsOf(text: string): Declaration[] {
  const tokens: string[] = [];
  /** The tokens that start a line. */
  const first = new Set<number>();
  for (const [token] of text.matchAll(CODE_TOKENS)) {
    if (token.includes("\n") && /^(?:\s|\/\*)/.test(token)) first.add(tokens.length);
    if (!isComment(token) && !/^\s+$/.test(token)) tokens.push(token);
  }
  const tokenAt = (index: number) => tokens[index] ?? "";
  const found: Declaration[] = [];
  /** The first token after `from` that `ends` holds of, outside any bracket opened since. */
  const until = (from: number, ends: (index: number) => boolean) => {
    let depth = 0;
    for (let index = from; index < tokens.length; index++) {
      if (depth === 0 && ends(index)) return index;
      if (OPEN.has(tokenAt(index))) depth += 1;
      if (CLOSE.has(tokenAt(index))) depth -= 1;
    }
    return tokens.length;
  };
  // `mail.default` is a name, not the start of `default function`.
  const goesOn = (index: number) =>
    GOES_ON.test(tokenAt(index)) && !/^\??\.$/.test(tokenAt(index - 1));
  const isEnd = (index: number) =>
    tokens[index] === ";" || (first.has(index) && STARTS.has(tokenAt(index)) && !goesOn(index - 1));
  /** The names `{ a, b: c, ...rest }` or `[a, b]` gives, between two brackets. */
  const taken = (from: number, to: number): string[] => {
    const names: string[] = [];
    for (let index = from; index < to; index++) {
      const next = Math.min(
        until(index, (each) => tokens[each] === ","),
        to,
      );
      const value = Math.min(
        until(index, (each) => tokens[each] === "="),
        next,
      );
      const renamed = until(index, (each) => tokens[each] === ":");
      const at = renamed < value ? renamed + 1 : index;
      if (OPEN.has(tokenAt(at))) names.push(...taken(at + 1, value - 1));
      else names.push(tokens.slice(at, value).findLast((each) => /^[\w$]+$/.test(each)) ?? "");
      index = next;
    }
    return names.filter((name) => name !== "");
  };
  const count = (token: string, from: number, to: number) =>
    tokens.slice(from, to).filter((each) => each === token).length;
  /** Whether a comma of the declaration `from` is before another name, and not in `<A, B = A>`. */
  const isNext = (from: number) => (index: number) =>
    tokens[index] === "," &&
    count("<", from, index) <= count(">", from, index) &&
    /^[\w$]+$/.test(tokenAt(index + 1)) &&
    /^[=:]$/.test(tokenAt(index + 2));
  let depth = 0;
  for (let index = 0; index < tokens.length; index++) {
    const token = tokenAt(index);
    if (OPEN.has(token)) depth += 1;
    if (CLOSE.has(token)) depth -= 1;
    if (depth !== 0) continue;
    const isFunction = token === "function";
    if (token === "default" && tokens[index - 1] === "export") {
      const next = tokens
        .slice(index + 1, index + 3)
        .filter((each) => !/^(async|abstract)$/.test(each));
      if (next[0] === "function" || TYPES.has(next[0] ?? "")) continue;
      const signature = tokens.slice(index, until(index, isEnd)).join(" ");
      found.push({ name: "default", signature, exported: true, type: false });
      continue;
    }
    if (!isFunction && !VALUES.has(token) && !TYPES.has(token)) continue;
    if (token === "const" && tokens[index + 1] === "enum") continue;
    let start = index;
    while (
      tokens[start] !== "export" &&
      /^(export|default|async|declare|abstract|const)$/.test(tokenAt(start - 1))
    ) {
      start -= 1;
    }
    const words = tokens.slice(start, index);
    const at = tokens[index + 1] === "*" ? index + 2 : index + 1;
    if (VALUES.has(token) && OPEN.has(tokenAt(at))) {
      const close = until(at + 1, (each) => CLOSE.has(tokenAt(each)));
      const signature = tokens.slice(index, until(at, isEnd)).join(" ");
      for (const name of taken(at + 1, close)) {
        found.push({ name, signature, exported: words.includes("export"), type: false });
      }
      index = close;
      continue;
    }
    const named = /^[\w$]+$/.test(tokenAt(at)) && tokens[at] !== "extends";
    if (!named && !words.includes("default")) continue;
    // `import type Mail from "./mail"` declares nothing.
    if (token === "type" && !/^[=<]$/.test(tokenAt(at + 1))) continue;
    let end: number;
    if (isFunction) {
      const params = until(at, (each) => tokens[each] === "(");
      const after = until(params + 1, (each) => tokens[each] === ")") + 1;
      end = until(
        after,
        (each) => isEnd(each) || (tokens[each] === "{" && !BEFORE_TYPE.has(tokenAt(each - 1))),
      );
    } else if (VALUES.has(token)) {
      const value = until(at, (each) => tokens[each] === "=" || isEnd(each));
      const last = until(value, isEnd);
      const arrow = until(value + 1, (each) => tokens[each] === "=>" || isEnd(each));
      end = tokens[at + 1] === ":" ? value : Math.min(arrow, last);
    } else if (token === "type") {
      end = until(at, isEnd);
    } else {
      end =
        until(until(at, (each) => tokens[each] === "{") + 1, (each) => tokens[each] === "}") + 1;
    }
    found.push({
      name: words.includes("default") ? "default" : tokenAt(at),
      signature: tokens
        .slice(index, end)
        .filter((each, position, all) => !(each === "," && CLOSE.has(all[position + 1] ?? "")))
        .join(" "),
      exported: words.includes("export"),
      type: TYPES.has(token),
    });
    // `const a = 1, b = 2`: what follows the comma is declared as `a` is.
    if (VALUES.has(token)) {
      const last = until(at, isEnd);
      let each = until(at, isNext(at));
      while (each < last) {
        const next = until(each + 1, isNext(each));
        const stop = Math.min(next, last);
        found.push({
          name: tokenAt(each + 1),
          signature: tokens.slice(each + 1, stop).join(" "),
          exported: words.includes("export"),
          type: false,
        });
        each = next;
      }
    }
    index = Math.max(index, end - 1);
  }
  return found;
}
