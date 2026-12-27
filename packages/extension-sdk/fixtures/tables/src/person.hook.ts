import { hook } from "@neithly-com/sdk";

import { people } from "./people";

export default hook.personStatus(async ({ person, db }) => {
  const row = await people.find(db, { id: person.id });
  return { status: row?.email ?? "No e-mail", detail: `${person.name ?? person.id} can sign in.` };
});
