// The other hook of the witness extension: it answers in place of the routes when asked to.
import { defineHook } from "@repo/extension-sdk";

export default defineHook({
  at: "api.request@1",
  run: ({ headers }) => (headers["x-stop"] ? { status: 418, body: { by: "witness" } } : undefined),
});
