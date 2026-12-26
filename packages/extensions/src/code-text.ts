/**
 * The tokens of a TypeScript text, close enough to find what it declares: a string may hold `/*`,
 * and a comment a quote. A `/` opens a regular expression only after what no value ends with, as
 * every reader of JavaScript has to guess.
 */
export const CODE_TOKENS =
  /\/\/[^\n]*|\/\*[^]*?\*\/|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\[^]|[^`\\])*`|(?<=(?:^|[(,=:[!&|?{};]|\breturn)\s*)\/(?![*/])(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\n])+\/|[\w$]+|=>|[=!]==?|[<>]=|\?\.|\s+|[^]/g;

export const isComment = (token: string) => token.startsWith("//") || token.startsWith("/*");

/** The code without its comments: what is told in one is not written. */
export const withoutComments = (text: string) =>
  text.replaceAll(CODE_TOKENS, (token) => (isComment(token) ? " " : token));
