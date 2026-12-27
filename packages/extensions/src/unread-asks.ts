import { keptAs } from "./brought-type";
import { takenOtherwise } from "./source-tokens";
import { callsOf, type filesRead, targetOf, type targetsIn } from "./table-needs";

// What a file asks of the tables in a way the tool does not read (ADR 0100): refused where the
// extension is built, since the project would be asked nothing and the code fail as it runs.

const TABLE_SDK = /^"(?:@neithly-com\/sdk|@repo\/extension-sdk)\/table"$/;

type Read = ReturnType<typeof filesRead>[number];

/** Where a name of the SDK is used otherwise than in the calls read: handed on, kept, renamed. */
function usedOtherwise(tokens: readonly string[], name: string | undefined, method?: string) {
  const read = new Set(callsOf(tokens, name, method).map(({ at }) => at));
  return tokens.some(
    (token, at) =>
      token === name &&
      !read.has(at) &&
      // `row.users`, `{ users: … }`, `users?: …`, `const users`: not the one of the SDK.
      !/^(?:\.|const|let|var|function)$/.test(tokens[at - 1] ?? "") &&
      tokens[at + 1] !== ":" &&
      !(tokens[at + 1] === "?" && tokens[at + 2] === ":") &&
      // A method of that name: the one of the SDK is never called so.
      !(method !== undefined && tokens[at + 1] === "("),
  );
}

/** The names a table points at a row by, which the file that makes them does not give it. */
const lostTargets = ({ file, names, rest }: Read, targets: ReturnType<typeof targetsIn>) =>
  [...names]
    .filter(
      ([name, from]) =>
        /^"\.\.?\//.test(from) &&
        callsOf(rest, name, "link").length > 0 &&
        !targets.has(targetOf(file, name, from)),
    )
    .map(([name]) => name);

/** The types of a project that may have no table that a file points a link at. */
function linkedOptional(
  { file, names, rest, sdk }: Read,
  targets: ReturnType<typeof targetsIn>,
  optional: ReadonlySet<string>,
) {
  const local = callsOf(rest, sdk.tableType).flatMap(({ at }) => keptAs(rest, at) ?? []);
  return [...names.keys(), ...local].flatMap((name) => {
    const key = targetOf(file, name, names.get(name));
    return optional.has(key) && callsOf(rest, name, "link").length > 0
      ? [targets.get(key) ?? name]
      : [];
  });
}

/** What could not be read of a file, one line each. */
export function unreadAsks(
  read: Read,
  targets: ReturnType<typeof targetsIn>,
  optional: ReadonlySet<string>,
): string[] {
  const { file, tokens, rest, sdk } = read;
  const problems: string[] = [];
  if (takenOtherwise(tokens, TABLE_SDK, ["users", "tableType"])) {
    problems.push(
      `${file}: it takes the SDK of tables whole or hands it on; write import { users } from "@neithly-com/sdk/table" in each file that uses it`,
    );
  }
  if (usedOtherwise(rest, sdk.users, "with") || usedOtherwise(rest, sdk.tableType)) {
    problems.push(
      `${file}: users and tableType are only called where they are imported, as users.with({ … }) and tableType("Groups", { … }), with no type between < and >`,
    );
  }
  for (const type of linkedOptional(read, targets, optional)) {
    problems.push(`${file}: nothing points at ${type}: a project may have no table of that type`);
  }
  if (file.endsWith(".table.ts")) {
    for (const name of lostTargets(read, targets)) {
      problems.push(
        `${file}: import ${name} from the file that makes it, not from one that hands it on`,
      );
    }
  }
  return problems;
}
