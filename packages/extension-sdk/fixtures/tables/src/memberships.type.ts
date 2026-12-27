import { column, tableType } from "@neithly-com/sdk/table";

import { groups } from "./groups.type";
import { people } from "./people";

// A table most projects do not have: adding the extension does not ask for it.
export const memberships = tableType("Memberships", {
  unique: true,
  optional: true,
  columns: { person: column("Person", people.link()), group: column("Group", groups.link()) },
});
