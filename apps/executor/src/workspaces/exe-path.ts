/**
 * The program that prints where the binary of the project's TypeScript is. TypeScript 7.1 takes
 * the Node modules it needs as an argument (`getExePath({ fs, module, path, url })`), where 7.0
 * took none and ignores one: both work given the modules. Called with none, 7.1 threw, the
 * language server did not start and the console said « not responding ».
 */
export const exePathScript = (locate: string) =>
  [
    'import fs from "node:fs";',
    'import module from "node:module";',
    'import path from "node:path";',
    'import url from "node:url";',
    `import exe from ${JSON.stringify(locate)};`,
    "console.log(exe({ fs, module, path, url }));",
  ].join(" ");
