import { z } from "zod";

import { applicationTypeSchema } from "./projects";
import { say } from "./say";

// The extensions of an instance (ADR 0032), as the API and the console share them: those it
// ships with, those imported from a folder of a public GitHub repository.

/**
 * A public GitHub repository, as `owner/name`: also taken as its address, with or without
 * `https://`, `www.` or `.git`.
 */
export const githubRepositorySchema = z
  .string()
  .trim()
  .transform((text) =>
    text
      .replace(/^(https?:\/\/)?(www\.)?github\.com\//i, "")
      .replace(/\.git$/i, "")
      .replace(/\/+$/, ""),
  )
  .pipe(
    z.string().regex(/^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/, {
      error: () => say("extension.repository"),
    }),
  );

/** A folder of a repository, relative, `""` for its root. */
const repositoryFolder = z
  .string()
  .trim()
  .max(200)
  .transform((text) => text.replace(/^\/+|\/+$/g, ""))
  .refine((path) => !path.split("/").includes(".."), { error: () => say("extension.folder") });

/** A tag or a branch, as git names them. */
const gitRef = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .regex(/^[A-Za-z0-9._/-]+$/, { error: () => say("extension.ref") });

export const extensionSourceSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("shipped") }),
  z.object({
    kind: z.literal("github"),
    repository: z.string(),
    folder: z.string(),
    ref: z.string(),
    commit: z.string(),
    installedAt: z.iso.datetime({ offset: true }),
  }),
]);

/**
 * Who stands behind an extension: the tool's own (shipped, or from the official repositories),
 * or anyone's. A marketplace will add certified ones.
 */
export const EXTENSION_TIERS = ["official", "community"] as const;

/** Why an extension of a repository cannot be installed, as the console says it. */
export const EXTENSION_REFUSALS = ["invalid_extension", "shipped", "id_taken"] as const;

/** An application of a project whose kind an extension brings. */
export const extensionUseSchema = z.object({
  projectId: z.string(),
  projectSlug: z.string(),
  projectName: z.string(),
  applicationId: z.string(),
  applicationName: z.string(),
  /** Its folder in `apps/`. */
  folder: z.string(),
});

export const extensionItemSchema = z.object({
  id: z.string(),
  name: z.string(),
  version: z.string(),
  description: z.string().nullable(),
  type: z.literal("app-kind"),
  tier: z.enum(EXTENSION_TIERS),
  source: extensionSourceSchema,
  /** What the kind it brings is. */
  family: applicationTypeSchema,
  language: z.string(),
  /** « Nouvelle application » can make an application of it. */
  model: z.boolean(),
  /** The tools its applications need, downloaded on first need. */
  tools: z.array(z.object({ name: z.string(), version: z.string() })),
  uses: z.array(extensionUseSchema),
});
export type ExtensionItem = z.infer<typeof extensionItemSchema>;

export const extensionsSchema = z.object({
  extensions: z.array(extensionItemSchema),
  /** The projects whose applications were not read (no executor answering): their uses are not told. */
  unread: z.number().int(),
});

/** Where an extension is imported from. Without `ref`, its latest tag, or its default branch. */
export const extensionSourceQuerySchema = z.object({
  repository: githubRepositorySchema,
  ref: gitRef.optional(),
});

/** What a repository offers at a ref: each folder with an `extension.json`. */
export const extensionSourcesSchema = z.object({
  repository: z.string(),
  defaultBranch: z.string(),
  /** Its tags, the latest first. */
  tags: z.array(z.string()),
  ref: z.string(),
  commit: z.string(),
  extensions: z.array(
    z.object({
      folder: z.string(),
      id: z.string().nullable(),
      name: z.string().nullable(),
      version: z.string().nullable(),
      description: z.string().nullable(),
      tools: z.array(z.object({ name: z.string(), version: z.string() })),
      /**
       * Why it cannot be installed: it does not parse, its id is a kind of the tool's own, or an
       * extension of that id comes from another repository.
       */
      problem: z.enum(EXTENSION_REFUSALS).nullable(),
      /** The version installed of the same extension, from this repository. */
      installed: z.string().nullable(),
    }),
  ),
});

export const installExtensionSchema = z.object({
  repository: githubRepositorySchema,
  folder: repositoryFolder,
  ref: gitRef,
});
export type InstallExtension = z.infer<typeof installExtensionSchema>;
