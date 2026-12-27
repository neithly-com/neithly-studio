import type { Lock } from "./lock";
import { serviceFunctions, sharedServiceName } from "./service-files";
import { importsOf, placedTokens, takenOtherwise, tokensOf } from "./source-tokens";

/**
 * The services an extension asks of the project (ADR 0104), read from its text without running it:
 * what it asks for by what it imports, what it answers by its `*.answer.ts`. The project says once
 * who answers each, in `services` of its lock file.
 */

/** The services of the tool, by the name the SDK gives them. */
export const SERVICES = ["email", "files", "notify", "ai"] as const;

/** The point of an application that takes the answers of an extension. */
export const ANSWERS_POINT = "api.answers@1";

/** Who answers a service with the code of the project: no extension has a key without its owner. */
export const PROJECT_ANSWERS = "project";

const SDK = /^"(?:@neithly-com\/sdk|@repo\/extension-sdk)"#/;

/** The services a file imports, each with the name it has there: `files`, or `files as kept`. */
function importedIn(text: string) {
  if (!SERVICES.some((service) => text.includes(service))) return [];
  return [...importsOf(tokensOf(text)).names].flatMap(([local, from]) => {
    const name = SDK.test(from) ? from.slice(from.indexOf("#") + 1) : undefined;
    const service = SERVICES.find((each) => each === name);
    return service === undefined ? [] : [{ local, service }];
  });
}

/** The name a `*.answer.ts` answers a service under: `email` in `export default email.answer(…)`. */
export function answeredAs(tokens: readonly string[]): string | undefined {
  const at = tokens.findIndex(
    (token, index) =>
      token === "export" &&
      tokens[index + 1] === "default" &&
      tokens.slice(index + 3, index + 6).join("") === ".answer(",
  );
  return at < 0 ? undefined : tokens[at + 2];
}

/** The service of the tool a `*.answer.ts` answers. */
export function serviceAnswered(text: string): string | undefined {
  const local = answeredAs(tokensOf(text));
  return importedIn(text).find((each) => each.local === local)?.service;
}

export const SDK_NAME = /^"(?:@neithly-com\/sdk|@repo\/extension-sdk)"$/;

/**
 * What is wrong with how a file takes the SDK, if anything: written otherwise than
 * `import { files } from "@neithly-com/sdk"`, what it asks for would not be seen, and its files would
 * not be set apart.
 */
export function sdkImportProblem(file: string, text: string): string | undefined {
  if (!/\.tsx?$/.test(file) || /\.test\.tsx?$/.test(file)) return undefined;
  const hidden = takenOtherwise(tokensOf(text), SDK_NAME, [...SERVICES, "service"]);
  return hidden
    ? `${file}: it takes the SDK whole or hands a service on; write import { email } from "@neithly-com/sdk" in each file that uses it`
    : undefined;
}

/** The services a file asks for: those it imports, but the one it answers. */
export function servicesAsked(file: string, text: string): string[] {
  if (!/\.tsx?$/.test(file) || /\.test\.tsx?$/.test(file)) return [];
  const answered = file.endsWith(".answer.ts") ? serviceAnswered(text) : undefined;
  return importedIn(text)
    .map((each) => each.service)
    .filter((service) => service !== answered);
}

/** Where the imports of a file end: after the last one, what closes it and the comment of its line. */
export function endOfImports(text: string) {
  const tokens = placedTokens(text);
  let end = 0;
  for (const [index, { token, to }] of tokens.entries()) {
    const before = tokens[index - 1]?.token;
    if (!token.startsWith('"') || (before !== "from" && before !== "import")) continue;
    // `export { x } from "./x"` is not one.
    const open = tokens.findLast((each, i) => i < index && /^(?:import|export)$/.test(each.token));
    if (open?.token === "import") end = to;
  }
  return end + /^(?:[^\S\n]*;)?(?:[^\S\n]*\/\/.*)?/.exec(text.slice(end))![0].length;
}

/** Whether someone answers a service in the application `folder`: who is chosen has to be there. */
const answersIn = (lock: Lock, folder: string, service: string) => {
  const who = lock.services?.[service];
  return (
    who === PROJECT_ANSWERS || (who !== undefined && !!lock.extensions[who]?.apps.includes(folder))
  );
};

/** Who can answer a service in a project: the extensions there that do, and the code of the project. */
export const answerersOf = (lock: Lock, service: string) => [
  ...Object.entries(lock.extensions).flatMap(([key, locked]) =>
    locked.answers?.some((answer) => answer.service === service) ? [key] : [],
  ),
  PROJECT_ANSWERS,
];

/** The services the extension `key` asks for, those the tool knows. */
export function servicesAskedBy(lock: Lock, key: string): string[] {
  const asks = lock.extensions[key]?.asks ?? [];
  const brought = Object.values(lock.extensions).flatMap((locked) => locked.brings ?? []);
  return [
    ...SERVICES.filter((service) => asks.includes(service)),
    ...asks.filter((service) => brought.some((each) => each.service === service)),
  ];
}

/** The applications of the extension `key` where no one answers a service. */
export const unansweredIn = (lock: Lock, key: string, service: string) =>
  (lock.extensions[key]?.apps ?? []).filter((folder) => !answersIn(lock, folder, service));

/**
 * The services an extension may use in an application where no one answers: each call fails. An
 * extension answers where it is installed only.
 */
export function unanswered(lock: Lock) {
  return Object.entries(lock.extensions).flatMap(([key, { id, allows = [] }]) =>
    allows.flatMap((service) =>
      unansweredIn(lock, key, service).map((folder) => ({ key, id, service, folder })),
    ),
  );
}

/** Where the project answers a service in an application: a file of its own code. */
export const answerFile = (folder: string, service: string) =>
  `apps/${folder}/src/${service}.answer.ts`;

const FUNCTIONS: Record<(typeof SERVICES)[number], Record<string, string>> = {
  email: { send: "to, subject, text, html" },
  files: { save: "path, content", read: "path", link: "path, seconds", remove: "path" },
  notify: { send: "to, text" },
  ai: { ask: "question, context, output" },
};

/**
 * The file the project fills in to answer a service: until then, each call fails and says so. For one
 * an extension brings, `source` is its code, which says its functions.
 */
export function answerTemplate(service: string, source?: string) {
  const known = SERVICES.find((each) => each === service);
  const at = service.lastIndexOf(".");
  const name = known ?? sharedServiceName(service.slice(at + 1));
  const from = known === undefined ? `@repo/${service.slice(0, at)}/public` : "@repo/extension-sdk";
  const functions = known === undefined ? serviceFunctions(source ?? "") : FUNCTIONS[known];
  return [
    `import { ${name} } from "${from}";`,
    "",
    `// What the extensions of the project ask of ${name} comes here (Project settings, Services).`,
    `const todo = () => {`,
    `  throw new Error("${service}.answer.ts answers nothing yet: write it");`,
    "};",
    "",
    `export default ${name}.answer({`,
    ...Object.entries(functions).flatMap(([each, fields]) => [
      `  // ${each}: async ({ ${fields} }) => { … }`,
      `  ${each}: todo,`,
    ]),
    "});",
    "",
  ].join("\n");
}
