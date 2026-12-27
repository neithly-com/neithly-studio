import { z } from "zod";

// Revision 31 (ADR 0100): what the extensions of a project know of a person, and what each can do
// for them, under the row of that person.

/** A text of an author, in the languages of the console. */
const said = z.object({ en: z.string(), fr: z.string() });

const personActionSchema = z.object({
  key: z.string(),
  name: said,
  /** What it allows, and what stays as it is: the sentences of its author, none when they gave none. */
  allows: z.array(said),
  keeps: z.array(said),
});

const personExtensionSchema = z.object({
  /** The key of the extension in the project: `neithly-com--basic-auth`. */
  extension: z.string(),
  status: said.nullable(),
  detail: said.nullable(),
  /** The extension did not say what it knows: it threw, or took too long. */
  failed: z.boolean(),
  actions: z.array(personActionSchema),
});

const personSchema = z.object({ id: z.string(), name: z.string().nullable() });

export const personExtensionsQuerySchema = z.object({ id: z.string().min(1).max(500) });

/** What one API of a project answers. */
export const adminPersonExtensionsSchema = z.object({
  person: personSchema,
  extensions: z.array(personExtensionSchema),
});

/** What the tool answers: the extensions of every API of the environment, each with its API. */
export const personExtensionsSchema = z.object({
  person: personSchema,
  extensions: z.array(personExtensionSchema.extend({ applicationId: z.uuid() })),
  /** The names of the APIs that did not answer: their extensions are missing from the list. */
  unanswered: z.array(z.string()),
  /**
   * The names of the admins of the tool, to whom an action is to be asked: given to a developer, where
   * only an admin runs one (a protected environment).
   */
  admins: z.array(z.string()),
});

/** An action asked for a person, of the extension of one API. */
export const actOnPersonSchema = z.strictObject({
  id: z.string().min(1).max(500),
  applicationId: z.uuid(),
  extension: z.string().min(1).max(200),
  action: z.string().min(1).max(100),
});

/** What the action answers. `copy` is in this answer alone: it is written nowhere. */
export const personActionDoneSchema = z.object({
  status: said.nullable(),
  detail: said.nullable(),
  copy: z.string().nullable(),
});

export type AdminPersonExtensions = z.infer<typeof adminPersonExtensionsSchema>;
export type PersonExtensions = z.infer<typeof personExtensionsSchema>;
export type ActOnPerson = z.infer<typeof actOnPersonSchema>;
export type PersonActionDone = z.infer<typeof personActionDoneSchema>;
