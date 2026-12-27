import {
  type MatchProblem,
  matchTables,
  type TypedTableIn,
  TABLE_TYPES_PATH,
  type TypeMatch,
  typedTablesIn,
  USERS_TYPE,
  withoutExtension,
  withoutPeople,
  withoutTypedTable,
  withRealLinks,
} from "@repo/element-index";
import { asksTables, type InstallResult, type Lock } from "@repo/extensions/apply";
import { type Message, messageText } from "@repo/extensions/messages";
import { type TableNeed, typeKey, typeName } from "@repo/extensions/table-needs";
import type { ExtensionPreview, SetTableType, TableMatch } from "@repo/schemas";

const SCHEMA_PATH = "packages/db/src/schema.ts";
const TABLE_FILE = /^packages\/db\/src\/.+\.table\.ts$/;

type Files = ReadonlyMap<string, string>;

/** A type that extensions of the project use, and what each asks of its tables. */
interface AskedType {
  type: string;
  label: string;
  /** The key of the extension that brings it; null for that of the tool. */
  from: string | null;
  unique: boolean;
  asked: { extension: string; columns: readonly TableNeed[] }[];
}

/** The type of the tool, before anything is asked of it. */
const PEOPLE: AskedType = { type: USERS_TYPE, label: "Users", from: null, unique: true, asked: [] };

/** What the extensions `keys` ask of the tables of the project, as the lock has it. */
function askedTypes(lock: Lock, keys: readonly string[]): AskedType[] {
  const locked = keys.flatMap((key) => {
    const extension = lock.extensions[key];
    return extension ? [{ key, extension }] : [];
  });
  const people = locked.flatMap(({ key, extension }) =>
    extension.people ? [{ extension: key, columns: extension.people }] : [],
  );
  return [
    ...(people.length > 0 ? [{ ...PEOPLE, asked: people }] : []),
    ...locked.flatMap(({ key, extension }) =>
      (extension.types ?? []).map(({ file, label, unique, columns }) => ({
        type: typeKey(key, typeName(file)),
        label,
        from: key,
        unique,
        asked: [{ extension: key, columns }],
      })),
    ),
  ];
}

type Locked = Lock["extensions"][string];
/** Whether an extension signs people in to accounts of its own, whatever table holds the others. */
const ownsAccounts = ({ people, providers }: Locked) =>
  people === undefined && providers.some(({ kind }) => kind === "auth");

/** Whether installing `keys` may leave out who signs in: `warnOfSignIns` then needs the tables read. */
export const mayLeaveOut = (lock: Lock, keys: readonly string[]) =>
  Object.values(lock.extensions).some(({ people }) => people !== undefined) &&
  keys.some((key) => {
    const extension = lock.extensions[key];
    return extension !== undefined && ownsAccounts(extension);
  });

/** Whether installing `keys` needs the tables of the project read. */
export const asksOfProject = (lock: Lock, keys: readonly string[]) =>
  keys.some((key) => {
    const extension = lock.extensions[key];
    return extension !== undefined && asksTables(extension);
  });

/** The files of `packages/db` that say its tables, drafts included: a table is exported by its schema. */
export async function tableFiles(
  committed: readonly string[],
  read: (path: string) => Promise<string | undefined>,
): Promise<Map<string, string>> {
  const files = new Map<string, string>();
  const add = async (path: string) => {
    const text = await read(path);
    if (text !== undefined) files.set(path, text);
  };
  await Promise.all([add(SCHEMA_PATH), add(TABLE_TYPES_PATH)]);
  const exported = [
    ...(files.get(SCHEMA_PATH) ?? "").matchAll(/\bfrom\s+["']\.\/([\w./-]+\.table)["']/g),
  ].map(([, path]) => `packages/db/src/${path}.ts`);
  const paths = new Set([...committed.filter((path) => TABLE_FILE.test(path)), ...exported]);
  await Promise.all([...paths].map(add));
  return files;
}

/** Every type a table of the project may have: that of the people, whoever asks for it, comes first. */
function allTypes(lock: Lock): AskedType[] {
  const asked = askedTypes(lock, Object.keys(lock.extensions));
  return asked.some(({ type }) => type === USERS_TYPE) ? asked : [PEOPLE, ...asked];
}

/** The tables to match: those the person chose, and those that have a type asked for already. */
function matchesOf(
  asked: readonly AskedType[],
  chosen: readonly TableMatch[],
  typed: readonly TypedTableIn[],
  nameOf: (key: string) => string,
) {
  const problems: Message[] = [];
  const matches = asked.flatMap(({ type, label, from, unique, asked: asks }): TypeMatch[] => {
    const own = chosen.filter((each) => each.type === type);
    const names = new Set(own.flatMap(({ table }) => ("name" in table ? [table.name] : [])));
    const already = typed.filter((each) => each.type === type && !names.has(each.tableName));
    if (unique && own.length + already.length === 0) {
      const name = nameOf(from ?? asks[0]?.extension ?? "");
      problems.push({ code: "typeUnmatched", name, type: label });
    }
    for (const { columns } of own) {
      for (const [key, answers] of Object.entries(columns)) {
        const needs = asks.find((each) => each.extension === key)?.columns ?? [];
        for (const need of Object.keys(answers)) {
          if (needs.some((each) => each.name === need)) continue;
          problems.push({ code: "needUnknown", key: nameOf(key), asked: need, type: label });
        }
      }
    }
    return [
      ...own.map(({ table, id, name, columns }) => ({
        type,
        label,
        unique,
        table,
        id,
        name,
        asked: asks.map((each) => ({ ...each, answers: columns[each.extension] ?? {} })),
      })),
      // The type is moved to another table only on purpose, which adding an extension is not: said by
      // `matchTables` when the person chose another one.
      ...already.map(({ tableName }) => ({
        type,
        label,
        unique,
        table: { name: tableName },
        asked: asks.map((each) => ({ ...each, answers: {} })),
      })),
    ];
  });
  for (const { type } of chosen) {
    if (asked.some((each) => each.type === type)) continue;
    const name = [...new Set(asked.flatMap((each) => each.asked.map((ask) => ask.extension)))]
      .map(nameOf)
      .join(", ");
    problems.push({ code: "typeUnknown", type, name });
  }
  return { matches, problems };
}

/** The files that say the tables, as an install leaves them. */
function afterInstall(branch: Files, { changes }: InstallResult) {
  const files = new Map(branch);
  for (const { path, content } of changes) {
    const saysTables = files.has(path) || path === TABLE_TYPES_PATH || TABLE_FILE.test(path);
    if (content !== null && saysTables) files.set(path, content);
  }
  return files;
}

/** The table a project whose people sign in had from the tool, before it had one of its own (ADR 0069). */
const TOOL_PEOPLE_TABLE = "auth_users";

/**
 * Warns of the sign-ins of the project that let no one in once its own table holds the people: those
 * that ask nothing of it know people by ids that are not of its rows. `keys` are what is installed.
 */
export function warnOfSignIns(
  result: InstallResult,
  keys: readonly string[],
  branch: Files,
  nameOf: (key: string) => string,
) {
  const { extensions } = result.lock;
  if (!Object.values(extensions).some(({ people }) => people)) return;
  const files = afterInstall(branch, result);
  const table = typedTablesIn(files)?.find(({ type }) => type === USERS_TYPE)?.tableName;
  if (table === undefined || table === TOOL_PEOPLE_TABLE) return;
  for (const [key, extension] of Object.entries(extensions)) {
    if (!ownsAccounts(extension)) continue;
    // Said when it comes, or when an extension that asks for the people does.
    if (!keys.includes(key) && !keys.some((each) => extensions[each]?.people)) continue;
    result.warnings.push(messageText({ code: "signInLeftOut", table, name: nameOf(key) }));
  }
}

/**
 * Takes out of the types what the extensions `keys` asked of the people before, when the version or the
 * settings installed (`result`, completed here) no longer ask it: left there, they would still sign
 * people in to that table.
 */
export async function dropPeople(
  result: InstallResult,
  keys: readonly string[],
  read: (path: string) => Promise<string | undefined>,
) {
  const gone = keys.filter((key) => !result.lock.extensions[key]?.people);
  const change = result.changes.find(({ path }) => path === TABLE_TYPES_PATH);
  const text = gone.length > 0 ? (change?.content ?? (await read(TABLE_TYPES_PATH))) : undefined;
  if (text === undefined) return;
  const content = gone.reduce(withoutPeople, text);
  if (content === text) return;
  if (change) change.content = content;
  else result.changes.push({ path: TABLE_TYPES_PATH, content });
}

/** The preview of what is asked, with the tables that have each type in `files`. */
function shownTypes(
  asked: readonly AskedType[],
  files: Files,
  nameOf: (key: string) => string,
): ExtensionPreview["tableTypes"] {
  const typed = typedTablesIn(files) ?? [];
  const named = (key: string) => ({ key, name: nameOf(key) });
  return asked.map(({ type, label, from, unique, asked: asks }) => ({
    type,
    label,
    extension: from === null ? null : named(from),
    unique,
    asked: asks.map(({ extension, columns }) => ({
      extension: named(extension),
      columns: columns.map(({ optional, unique: one, ignoreCase, to, ...need }) => ({
        ...need,
        ...(to === undefined
          ? {}
          : { to: to === USERS_TYPE || to === "self" ? to : typeKey(extension, to) }),
        optional: optional === true,
        unique: one === true,
        ignoreCase: ignoreCase === true,
      })),
    })),
    tables: typed
      .filter((each) => each.type === type)
      .map(({ tableName, id, name, columns }) => ({ table: tableName, id, name, columns })),
  }));
}

/**
 * Matches the tables of the project to what the extensions `keys` ask of them, over what their install
 * writes (`result`, completed here): the types, the columns and the tables that are missing.
 */
export function matchInstalled(
  result: InstallResult,
  keys: readonly string[],
  chosen: readonly TableMatch[],
  branch: Files,
  nameOf: (key: string) => string,
): ExtensionPreview["tableTypes"] {
  const asked = askedTypes(result.lock, keys);
  const files = afterInstall(branch, result);
  const typed = typedTablesIn(files);
  if (!typed) {
    result.problems.push(messageText({ code: "typesUnread", path: TABLE_TYPES_PATH }));
    return shownTypes(asked, branch, nameOf);
  }
  const { matches, problems } = matchesOf(asked, chosen, typed, nameOf);
  const written = matchTables(files, matches);
  result.problems.push(
    ...[...problems, ...written.problems.map(asMessage)].map((problem) => messageText(problem)),
  );
  if (result.problems.length > 0) return shownTypes(asked, branch, nameOf);
  for (const { path, text } of written.files) {
    files.set(path, text);
    const change = result.changes.find((each) => each.path === path);
    if (change) change.content = text;
    else result.changes.push({ path, content: text });
  }
  return shownTypes(asked, files, nameOf);
}

const asMessage = (problem: MatchProblem): Message => problem;

/**
 * The types of the project without what the extensions `keys` asked, once they are gone. Whatever the
 * lock says they ask now: a change of their settings may have left what they asked before.
 */
export async function withoutMatches(
  read: (path: string) => Promise<string | undefined>,
  keys: readonly string[],
) {
  const text = await read(TABLE_TYPES_PATH);
  if (text === undefined) return [];
  const content = keys.reduce(withoutExtension, text);
  return content === text ? [] : [{ path: TABLE_TYPES_PATH, content }];
}

/** The foreign keys of the project for the tables an extension leaves (`RemoveInput.realLinks`). */
export const realLinksIn =
  (branch: Files) => (path: string, text: string, types: Readonly<Record<string, string>>) =>
    withRealLinks(path, text, types, branch);

/** The types of a project, and the tables that have each. */
export const typesOf = (lock: Lock, branch: Files, nameOf: (key: string) => string) =>
  shownTypes(allTypes(lock), branch, nameOf);

/** What changing the type of a table, or its columns, writes in the branch, and why it could not. */
export function retyped(
  lock: Lock,
  branch: Files,
  { leaves, match }: Pick<SetTableType, "leaves" | "match">,
  nameOf: (key: string) => string,
): { problems: Message[]; changes: { path: string; content: string }[] } {
  const files = new Map(branch);
  const unread = {
    problems: [{ code: "typesUnread", path: TABLE_TYPES_PATH } as const],
    changes: [],
  };
  const typed = typedTablesIn(files);
  if (!typed) return unread;
  const left = typed.find((each) => each.type === leaves?.type && each.tableName === leaves.table);
  if (left) {
    const text = files.get(TABLE_TYPES_PATH) ?? "";
    files.set(TABLE_TYPES_PATH, withoutTypedTable(text, left.type, left.table));
  }
  if (match) {
    const asked = allTypes(lock).filter(({ type }) => type === match.type);
    if (asked.length === 0) {
      const name = nameOf(match.type.split(":")[0] ?? "");
      return { problems: [{ code: "typeUnknown", type: match.type, name }], changes: [] };
    }
    // The other tables of a type made for several stay as they are.
    const { matches, problems } = matchesOf(asked, [match], [], nameOf);
    const written = matchTables(files, matches);
    const all = [...problems, ...written.problems.map(asMessage)];
    if (all.length > 0) return { problems: all, changes: [] };
    for (const { path, text } of written.files) files.set(path, text);
  }
  const changes = [...files].flatMap(([path, content]) =>
    content === branch.get(path) ? [] : [{ path, content }],
  );
  return { problems: [], changes };
}
