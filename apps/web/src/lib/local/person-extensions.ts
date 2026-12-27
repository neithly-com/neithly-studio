import {
  actOnPerson,
  type AdminReader,
  type AdminTarget,
  type Deployed,
  readPersonExtensions,
  RelayRefusal,
} from "@repo/environment-reader";
import type { ActOnPerson } from "@repo/schemas";

import { logFailure } from "#src/lib/log-failure";

/** Local as the relay of this browser holds it, and how it calls one of its applications. */
interface Local {
  protected: boolean;
  deployed: readonly Pick<Deployed, "applicationId" | "name" | "type">[];
  admin: AdminReader;
  call: <T>(applicationId: string, ask: (target: AdminTarget) => Promise<T>) => Promise<T>;
}

/** What the extensions of Local know of a person, as the API of the tool answers it for the others. */
export const localPersonExtensions = async ({ deployed, admin, call }: Local, id: string) => ({
  ...(await readPersonExtensions({
    id,
    apis: deployed,
    admin,
    call,
    failed: (name, error) => logFailure(`The extensions of ${name} did not answer`, error),
  })),
  admins: [],
});

/**
 * An action of an extension on a person of Local. Nothing is kept in the activity of the tool: the data
 * of Local never reaches its server. For the same reason no one checks who asks: a protected Local
 * takes no action, as it takes no write.
 */
export async function localAction(local: Local, asked: ActOnPerson) {
  if (local.protected) {
    throw new RelayRefusal(
      403,
      "This environment is protected: the extensions act on nobody here, as this browser cannot check who asks",
    );
  }
  return local.call(asked.applicationId, (target) => actOnPerson(local.admin, target, asked));
}
