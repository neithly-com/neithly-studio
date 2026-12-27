import { route } from "@neithly-com/sdk";
import { z } from "zod";

// A route is found by its suffix, `.route.ts`: it needs no registration.
export default route.get(
  "/word-tools/hello",
  // `access` is required: "public", "key" (the key of the app) or "user" (someone signed in).
  { access: "public", summary: "Says hello", output: { text: z.string() } },
  () => ({ text: "Hello" }),
);
