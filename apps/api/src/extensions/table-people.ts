import { TABLE_TYPES_PATH, typedTablesIn, USERS_TYPE, withoutPeople } from "@repo/element-index";
import type { InstallResult, Lock } from "@repo/extensions/apply";
import { messageText } from "@repo/extensions/messages";

import { afterInstall, type Files } from "./table-matches";

// Who signs in, once a table of the project holds the people (ADR 0100): the extensions that work on
// that table, and those that keep accounts of their own.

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
