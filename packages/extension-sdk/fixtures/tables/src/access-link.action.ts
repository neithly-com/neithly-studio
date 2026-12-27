import { action, error } from "@neithly-com/sdk";

import { people } from "./people";

export default action(
  { en: "Create an access link", fr: "Créer un lien d'accès" },
  {
    on: people,
    allows: ["Whoever opens it enters the account and chooses a new password."],
    keeps: ["The current password, until the link is used."],
  },
  ({ row }) => {
    if (row.blocked) throw error(409, "This account is blocked");
    return {
      status: "Link created, valid for 24 hours",
      detail: `Send it to ${row.name ?? row.email}, who chooses their password there.`,
      copy: `https://shop.example/access/${row.id}`,
    };
  },
);
