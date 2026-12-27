import { createCalledWorkflow, typedTablesIn, USERS_TYPE } from "@repo/element-index";
import { type InstallResult, LOCK_FILE } from "@repo/extensions/apply";
import { lockText } from "@repo/extensions/lock";
import { messageText } from "@repo/extensions/messages";
import {
  declaredFields,
  missingFields,
  NEW_PERSON_SLUG,
  newPersonSource,
  sentFields,
} from "@repo/extensions/new-person";

import { afterInstall, type Files } from "./table-matches";

/**
 * Writes the workflow « New person » (ADR 0100, #2002) at the first add of an extension that asks
 * for the people, once the table of the people is matched: in a module of its own in the application
 * of the extension, with no route. The lock says it was written, so an update never writes it again
 * and the project keeps it when the extension goes. A table with no column for a field every sign-in
 * sends refuses the add, naming the field.
 */
export async function writeNewPerson(
  result: InstallResult,
  keys: readonly string[],
  branch: Files,
  read: (path: string) => Promise<string | undefined>,
) {
  if (result.lock.newPerson !== undefined || result.problems.length > 0) return;
  const askers = keys.filter((key) => result.lock.extensions[key]?.people !== undefined);
  // The workflow is what a sign-in sends its people to, and a sign-in asks for the e-mail: an
  // extension that only reads the people (a role, a group) has nobody to sign up, so it neither
  // writes the workflow nor needs a column for it. The next add of one that asks does (#2303).
  const asksEmail = askers.some((key) =>
    (result.lock.extensions[key]?.people ?? []).some((asked) => asked.name === "email"),
  );
  if (!asksEmail) return;
  const app = askers.flatMap((key) => result.lock.extensions[key]?.apps ?? [])[0];
  const people = typedTablesIn(afterInstall(branch, result))?.find(
    (typed) => typed.type === USERS_TYPE,
  );
  if (askers.length === 0 || app === undefined || people === undefined) return;
  // The e-mail is what the extensions ask; the name is the display name the person matched.
  const asked: Record<string, string> = Object.assign(
    {},
    ...askers.map((key) => people.columns[key] ?? {}),
  );
  const columns = {
    ...(asked["email"] === undefined ? {} : { email: asked["email"] }),
    ...(people.name[0] === undefined ? {} : { name: people.name[0] }),
  };
  const missing = missingFields(columns);
  if (missing.length > 0) {
    result.problems.push(
      messageText({ code: "newPersonField", table: people.tableName, field: missing.join(", ") }),
    );
    return;
  }
  const appModule = `apps/${app}/src/app.module.ts`;
  const text = await read(appModule);
  // An application with no module of its own, or without the engine, has nothing to call.
  if (
    text === undefined ||
    (await read(`apps/${app}/src/workflows/workflows.module.ts`)) === undefined
  ) {
    return;
  }
  const made = createCalledWorkflow(
    {
      folder: `apps/${app}/src/people`,
      slug: NEW_PERSON_SLUG,
      source: newPersonSource({ export: people.table, id: people.id, columns }),
    },
    { path: appModule, text },
  );
  if ("refused" in made) {
    result.problems.push(messageText({ code: "newPersonNotWritten", reason: made.refused }));
    return;
  }
  for (const file of made.files) result.changes.push({ path: file.path, content: file.text });
  const written = made.files.find((file) => file.path.endsWith(".workflow.ts"));
  if (!written) return;
  result.lock.newPerson = { file: written.path };
  // The lock was written before: it says now that the workflow is there (version 12), or the next
  // add would write it again over what the project changed in it.
  const saved = result.changes.find((change) => change.path === LOCK_FILE);
  if (saved) saved.content = lockText(result.lock);
  else result.changes.push({ path: LOCK_FILE, content: lockText(result.lock) });
}

/**
 * Refuses an add or an update whose code sends the workflow « New person » a field it does not take,
 * naming the field and the file (#2002): the engine would refuse that call in every sign-up (#1953).
 * What the workflow takes is read from its file, which the project may have changed, or is the
 * common fields when it is not written yet.
 */
export async function refuseUnknownFields(
  result: InstallResult,
  read: (path: string) => Promise<string | undefined>,
) {
  const senders = result.changes.flatMap((change) =>
    change.content === null || !change.path.endsWith(".ts")
      ? []
      : [{ path: change.path, fields: sentFields(change.content) }],
  );
  if (!senders.some(({ fields }) => fields.length > 0)) return;
  const file = result.lock.newPerson?.file;
  const written = result.changes.find((change) => change.path === file)?.content;
  const workflow = written ?? (file === undefined ? undefined : await read(file));
  const taken = new Set(declaredFields(workflow));
  for (const { path, fields } of senders) {
    for (const field of fields.filter((each) => !taken.has(each))) {
      result.problems.push(messageText({ code: "newPersonSent", file: path, field }));
    }
  }
}
