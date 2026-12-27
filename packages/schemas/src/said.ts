import { z } from "zod";

/**
 * The code and values of the sentences of `problems` and `warnings` that the console says in its
 * own words (`@repo/extensions/messages`).
 */
export const saidSchema = z.array(
  z.object({
    text: z.string(),
    /** The code, and the values of the sentence by name. */
    message: z.object({ code: z.string() }).catchall(z.union([z.string(), z.array(z.string())])),
  }),
);
