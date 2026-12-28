import { defineHook } from "@neithly-com/sdk";

/** Makes the admin API of the project list `simulate`, as an extension of permissions does. */
export default defineHook({
  at: "api.simulation@1",
  run: () => ({ tables: [] }),
});
