import { inOwnTable } from "../provider/people";
import { people } from "../provider/project-people";
import type { SignedIn } from "../provider/sign-in";

/**
 * The people of the table of type Users, read with the database `db` gives: none when no table has
 * the type. `own` tells a table of the project from `auth_users`, where a caller has a row at their
 * first call.
 */
export function knownPeople(db: () => unknown) {
  const table = people?.table();
  if (!people || !table) return undefined;
  const known = people;
  return {
    table,
    own: inOwnTable(known),
    isAskedBy: (extension: string) => known.isAskedBy(extension),
    find: (id: string) => known.find(db(), id),
    block: (id: string, blocked: boolean) => known.block(db(), id, blocked),
  };
}

/** Why that table refuses who an extension signed in, or nothing when it lets them in. */
export async function refusedBy(
  known: NonNullable<ReturnType<typeof knownPeople>>,
  { user, extension }: SignedIn,
) {
  // The id 5 of an extension that keeps its own accounts is not the row 5 of the project.
  if (known.own && !known.isAskedBy(extension)) {
    return { status: 401, message: "This account comes from another sign-in method" } as const;
  }
  const person = await known.find(user.id);
  if (person?.blocked) return { status: 403, message: "This account is blocked" } as const;
  if (!person && known.own) {
    return { status: 401, message: "This account no longer exists" } as const;
  }
  return undefined;
}
