import { CODE_TOKENS, isComment } from "./code-text";

/** The first string a key is given in the call of `define…` of a file: `method: "POST"`. */
export function given(text: string, key: string) {
  return new RegExp(`\\b${key}\\s*:\\s*["'\`]([^"'\`]+)["'\`]`).exec(text)?.[1];
}

/**
 * What the object given to `call` says itself: neither what is written before it, nor what its
 * values hold (`run: () => ({ body: { order: "last" } })`), nor its comments.
 */
export function ownKeys(text: string, call: string) {
  let depth = 0;
  let own = "";
  for (const [token] of text.slice(Math.max(0, text.indexOf(call))).matchAll(CODE_TOKENS)) {
    if (/^[)\]}]$/.test(token)) depth -= 1;
    // Inside the parenthesis of the call, then the brace of its object.
    if (depth === 2 && !isComment(token)) own += token;
    if (/^[([{]$/.test(token)) depth += 1;
    // Its object ends: what follows, the handler of a short function, says nothing of it.
    if (depth <= 1 && own !== "") break;
  }
  return own;
}
