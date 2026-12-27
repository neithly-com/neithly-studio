import { hook } from "@neithly-com/sdk";

import { people } from "./people";

/** What the tab « Extensions » of a person says of this one. */
export default hook.personStatus(async ({ person, db }) => {
  const row = await people.find(db, { id: person.id });
  return { status: row?.email ?? "No e-mail", detail: `${person.name ?? person.id} is in a team.` };
});
