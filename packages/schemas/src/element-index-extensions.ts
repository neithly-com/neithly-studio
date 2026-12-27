import { z } from "zod";

/** A text of an extension in the languages of the console. */
export const textsSchema = z.object({ en: z.string(), fr: z.string() });

/** A workflow of an extension (ADR 0097), which the tool versions and no module declares. */
export const extensionWorkflowFields = {
  kind: z.literal("extension-workflow"),
  /** What the engine calls it: `acme--stripe--thank-customer`. */
  slug: z.string(),
  extension: z.string(),
  /** The text its extension shows it by. */
  label: textsSchema.optional(),
};
