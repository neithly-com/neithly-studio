/**
 * The tokens of a TypeScript text, close enough to find what it declares: a string may hold `/*`,
 * and a comment a quote. A `/` opens a regular expression only after what no value ends with, as
 * every reader of JavaScript has to guess. A template may hold others in what it computes, one
 * level deep: past that, it is cut at the next backtick. A comment or a template left open goes to
 * the end of the file, so that its end is not looked for again at each of its characters.
 *
 * Not `source-tokens.ts`, which compares codes: it leaves out the lines and the `;` that end a
 * declaration here, and the code a template computes.
 */
export const CODE_TOKENS =
  /\/\/[^\n]*|\/\*(?:[^]*?\*\/|[^]*)|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\[^]|\$\{(?:[^`{}"']|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\{[^`{}]*\}|`(?:\\[^]|[^`\\])*`)*\}|\$(?!\{)|[^`\\$])*`|`(?:\\[^]|[^`\\])*`?|(?<=(?:^|[(,=:[!&|?{};]|=>|\breturn)\s*)\/(?![*/])(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\n])+\/|[\w$]+|=>|[=!]==?|[<>]=|\?\.|\s+|[^]/g;

export const isComment = (token: string) => token.startsWith("//") || token.startsWith("/*");

/** The code without its comments: what is told in one is not written. */
export const withoutComments = (text: string) =>
  text.replaceAll(CODE_TOKENS, (token) => (isComment(token) ? " " : token));

/** What a template computes: `${mail.last()}`. */
const COMPUTED =
  /\$\{((?:[^`{}"']|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\{[^`{}]*\}|`(?:\\[^]|[^`\\])*`)*)\}/g;

/** Rewrites each token of a code but its comments and blanks, given the three before it, last first. */
export function mapTokens(
  text: string,
  write: (token: string, before: readonly string[]) => string,
) {
  let before: string[] = [];
  return text.replaceAll(CODE_TOKENS, (token) => {
    if (isComment(token) || /^\s+$/.test(token)) return token;
    const written = write(token, before);
    before = [token, ...before.slice(0, 2)];
    return written;
  });
}

/** Whether a text there is the name of what the code imports: after `from`, `import(`, `optional(`. */
export const isImportedAfter = ([last = "", second = "", third = ""]: readonly string[]) =>
  /^(?:from|import)$/.test(last) ||
  (last === "(" && (second === "import" || (second === "optional" && !/^\??\.$/.test(third))));

/**
 * The code without its comments nor what its texts say, but for the name of what it imports:
 * `"mail.sent"` reads nothing of `mail`. A template keeps what it computes.
 */
export const withoutTexts = (text: string): string =>
  mapTokens(withoutComments(text), (token, before) => {
    if (token.length > 1 && token.startsWith("`")) {
      const computed = [...token.matchAll(COMPUTED)].map((each) => each[1] ?? "");
      return `(${withoutTexts(computed.join(","))})`;
    }
    if (/^["']/.test(token)) return isImportedAfter(before) ? token : '""';
    // A regular expression.
    return token.length > 1 && token.startsWith("/") ? '""' : token;
  });
