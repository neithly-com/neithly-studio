import {
  type ActOnPerson,
  adminPersonExtensionsSchema,
  type PersonExtensions,
  personActionDoneSchema,
  servesAdmin,
  servesFeature,
} from "@repo/schemas";

import type { AdminReader, AdminTarget } from "./admin-reader";
import type { Deployed } from "./environment-reader";
import { RelayRefusal } from "./errors";

/** An API asked for the extensions it runs. */
type Api = Pick<Deployed, "applicationId" | "name" | "type">;

/** What an API said of the person: nothing when it has no such person, or predates revision 31. */
type Said = { person: PersonExtensions["person"]; extensions: PersonExtensions["extensions"] };

/**
 * What the extensions of an environment know of a person, and their actions on them (revision 31).
 * Each API runs the extensions installed in it: all are asked, where a read of the data asks only
 * one. An extension of two APIs is given once, as they share the database. An API that fails is
 * named beside what the others say.
 */
export async function readPersonExtensions({
  id,
  apis,
  admin,
  call,
  failed,
}: {
  id: string;
  /** What the environment deploys, in the order the applications were declared. */
  apis: readonly Api[];
  admin: AdminReader;
  /** Calls the admin API of one application (EnvironmentReader.application). */
  call: <T>(applicationId: string, ask: (target: AdminTarget) => Promise<T>) => Promise<T>;
  /** Told each API that failed while another answered, for the log. */
  failed: (name: string, error: unknown) => void;
}): Promise<Omit<PersonExtensions, "admins">> {
  const asked = apis.filter((item) => servesAdmin(item));
  if (asked.length === 0) throw new RelayRefusal(404, "No API is deployed in this environment");

  let outdated: AdminTarget | undefined;
  let absent = false;
  const ask = (applicationId: string) =>
    call(applicationId, async (target): Promise<Said | undefined> => {
      if (!servesFeature(await admin.meta(target), "people.extensions")) {
        outdated = target;
        return undefined;
      }
      try {
        const { person, extensions } = await admin.get(
          target,
          "people/extensions",
          adminPersonExtensionsSchema,
          { query: { id }, on404: "resource" },
        );
        return { person, extensions: extensions.map((each) => ({ ...each, applicationId })) };
      } catch (error) {
        // Not a person of this API: another one may know them.
        if (!(error instanceof RelayRefusal && error.status === 404)) throw error;
        absent = true;
        return undefined;
      }
    });

  const answers = await Promise.allSettled(asked.map((item) => ask(item.applicationId)));
  const said = answers.flatMap((answer) =>
    answer.status === "fulfilled" && answer.value ? [answer.value] : [],
  );
  const failures = answers.flatMap((answer, at) =>
    answer.status === "rejected" ? [{ name: asked[at]?.name ?? "", error: answer.reason }] : [],
  );
  const [first] = said;
  if (!first) {
    const [failure] = failures;
    if (failure) throw failure.error;
    // Every API that answered predates the actions, or none of those that have them knows this person.
    if (outdated && !absent) await admin.require(outdated, "people.extensions");
    throw new RelayRefusal(404, "No such person");
  }
  for (const { name, error } of failures) failed(name, error);

  const extensions = new Map<string, PersonExtensions["extensions"][number]>();
  for (const each of said.flatMap((answer) => answer.extensions)) {
    if (!extensions.has(each.extension)) extensions.set(each.extension, each);
  }
  return {
    person: first.person,
    extensions: [...extensions.values()],
    unanswered: failures.map(({ name }) => name),
  };
}

/** The code of an extension runs in it, which may call another service: longer than a read. */
export const PERSON_ACTION_TIMEOUT_MS = 30_000;

/** Runs an action of an extension on a person, once: what the extension refuses is a 409, with its sentence. */
export async function actOnPerson(
  admin: AdminReader,
  target: AdminTarget,
  { id, extension, action }: ActOnPerson,
  /** Called once nothing but the action itself is left to send. */
  sent: () => void = () => {},
) {
  await admin.require(target, "people.extensions");
  sent();
  return admin.act(target, "people/actions", {
    body: { id, extension, action },
    schema: personActionDoneSchema,
    timeoutMs: PERSON_ACTION_TIMEOUT_MS,
  });
}
