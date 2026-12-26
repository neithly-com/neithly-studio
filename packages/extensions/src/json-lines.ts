/**
 * The line of a value in a JSON text, from its path (`["body", 1, "label"]`), so that `check` can
 * say where a file is wrong. A small reader that keeps positions, since JSON.parse drops them; it
 * only runs on text JSON.parse has already accepted. A path that leads nowhere gives line 1.
 */
export function lineOf(source: string, path: readonly (string | number)[]): number {
  let at = 0;
  let line = 1;
  const skipSpace = () => {
    while (at < source.length && /\s/.test(source[at]!)) {
      if (source[at] === "\n") line++;
      at++;
    }
  };
  const readString = () => {
    const start = at++;
    while (source[at] !== '"') at += source[at] === "\\" ? 2 : 1;
    at++;
    return JSON.parse(source.slice(start, at)) as string;
  };
  /** Moves past one value, whatever it is. */
  const skipValue = () => {
    skipSpace();
    const open = source[at];
    if (open === '"') readString();
    else if (open === "{" || open === "[") {
      at++;
      for (;;) {
        skipSpace();
        if (source[at] === "}" || source[at] === "]") {
          at++;
          return;
        }
        if (source[at] === ",") at++;
        else {
          if (open === "{") {
            readString();
            skipSpace();
            at++; // the colon
          }
          skipValue();
        }
      }
    } else while (at < source.length && !/[\s,\]}]/.test(source[at]!)) at++;
  };
  /** The line of the value at `rest` inside the value at `at`, with `at` left after it. */
  const find = (rest: readonly (string | number)[]): number | undefined => {
    skipSpace();
    const here = line;
    if (rest.length === 0) return here;
    const [head, ...tail] = rest;
    const open = source[at];
    if (open !== "{" && open !== "[") return undefined;
    at++;
    for (let index = 0; ;) {
      skipSpace();
      if (source[at] === "}" || source[at] === "]") return undefined;
      if (source[at] === ",") {
        at++;
        continue;
      }
      let name: string | number = index++;
      if (open === "{") {
        name = readString();
        skipSpace();
        at++; // the colon
      }
      if (name === head) return find(tail);
      skipValue();
    }
  };
  return find(path) ?? 1;
}
