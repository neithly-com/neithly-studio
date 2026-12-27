/**
 * The pieces of a code that hide others: a comment, a string (`"image/*"` opens no comment), else
 * one character. A flag `g` keeps no place between two `matchAll`.
 */
export const CODE_TOKENS =
  /\/\/.*|\/\*[^]*?\*\/|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`|[^]/g;

export const isComment = (token: string) => /^\/[/*]/.test(token);

export const withoutComments = (text: string) =>
  text.replaceAll(CODE_TOKENS, (token) => (isComment(token) ? " " : token));
