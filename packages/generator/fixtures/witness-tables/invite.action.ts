import { action, error } from "@neithly-com/sdk";

import { people } from "./people";

/** An action on the row of a person: what it gives to copy comes from the project's own columns. */
export default action(
  { en: "Create an invitation", fr: "Créer une invitation" },
  {
    on: people,
    allows: ["Whoever has it enters as this person."],
    keeps: ["Their password, until the invitation is used."],
  },
  ({ row }) => {
    if (row.blocked) throw error(409, "This account is blocked");
    return { status: "Invitation created", copy: `invite-${row.id}-${row.email}` };
  },
);
