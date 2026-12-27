import { column, tableType } from "@neithly-com/sdk/table";

import { groups } from "./groups.type";
import { people } from "./people";

// The project has no such table, and the extension is added all the same.
export const memberships = tableType("Memberships", {
  unique: true,
  optional: true,
  columns: { person: column("Person", people.link()), group: column("Group", groups.link()) },
});
