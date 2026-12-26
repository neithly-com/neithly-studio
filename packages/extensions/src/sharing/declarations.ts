import { CODE_TOKENS, isComment } from "../code-text";

export type Declaration = { name: string; signature: string; exported: boolean; type: boolean };

const OPEN = new Set(["(", "[", "{"]);
const CLOSE = new Set([")", "]", "}"]);
const TYPES = new Set(["type", "interface", "class", "enum"]);
/** After these a `{` opens a type: after anything else, the body of the function. */
const BEFORE_TYPE = new Set([":", "|", "&", "=>", "<", ",", "?", "extends", "is", "keyof", "("]);

/** The declarations at the top of a file, each as others see it: a function without its body. */
export function declarationsOf(text: string): Declaration[] {
  const tokens = [...text.matchAll(CODE_TOKENS)]
    .map((found) => found[0])
    .filter((token) => !isComment(token) && !/^\s+$/.test(token));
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
  const isEnd = (index: number) => tokens[index] === ";";
  let depth = 0;
  for (let index = 0; index < tokens.length; index++) {
    const token = tokenAt(index);
    if (OPEN.has(token)) depth += 1;
    if (CLOSE.has(token)) depth -= 1;
    if (depth !== 0) continue;
    const isFunction = token === "function";
    if (!isFunction && token !== "const" && token !== "let" && !TYPES.has(token)) continue;
    let start = index;
    while (/^(export|default|async|declare|abstract)$/.test(tokenAt(start - 1))) start -= 1;
    const words = tokens.slice(start, index);
    const at = tokens[index + 1] === "*" ? index + 2 : index + 1;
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
    } else if (token === "const" || token === "let") {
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
    index = Math.max(index, end - 1);
  }
  return found;
}
