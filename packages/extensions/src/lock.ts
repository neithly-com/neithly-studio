import { z } from "zod";

import { needSchema, typeFields } from "./table-needs";

/**
 * `neithly-studio.extensions.json`, at the root of a project (ADR 0051): the extensions it has and what each
 * brought. Whatever links the project to them is written from it.
 */

export const LOCK_FILE = "neithly-studio.extensions.json";

const routeOverride = z.object({
  path: z.string().startsWith("/").optional(),
  access: z
    .union([z.enum(["public", "key", "user", "closed"]), z.object({ role: z.string().min(1) })])
    .optional(),
  rateLimit: z
    .object({ requests: z.int().positive(), seconds: z.int().positive() })
    .nullable()
    .optional(),
});
export type LockedOverride = z.infer<typeof routeOverride>;

/**
 * What an extension said of how it knows the others, copied at install (ADR 0091): the checks of a
 * project then need neither the network nor the manifest of a version that may be gone. Read
 * loosely: a name this tool does not know stays, and is judged where it is used.
 */
const reasonText = z.object({ en: z.string(), fr: z.string() });
const lockedRelations = {
  /** Why it is here: asked for by the person, or brought by an extension that needs it. */
  reason: z.enum(["chosen", "dependency"]).optional(),
  provides: z.array(z.string()).optional(),
  requires: z
    .array(
      z.union([
        z.object({ extension: z.string(), range: z.string().optional() }),
        z.object({ capability: z.string() }),
      ]),
    )
    .optional(),
  conflicts: z
    .array(
      z.union([
        z.object({ extension: z.string(), range: z.string().optional(), reason: reasonText }),
        z.object({ capability: z.string(), reason: reasonText }),
      ]),
    )
    .optional(),
  integrates: z.array(z.object({ extension: z.string(), range: z.string().optional() })).optional(),
  /**
   * What it says on its removal, read once at install in each language of the console (its
   * `locales/` files are not kept): the console shows its own language, else English.
   */
  removal: z
    .object({
      title: z.record(z.string(), z.string()),
      text: z.record(z.string(), z.string()),
      /** The table of what closes: where to read it, its titles read in each language. */
      list: z
        .object({
          document: z.string(),
          path: z.string(),
          when: z.array(z.object({ path: z.string(), equals: z.union([z.boolean(), z.string()]) })),
          columns: z
            .array(
              z.union([
                z.object({
                  title: z.record(z.string(), z.string()),
                  capture: z.union([z.number(), z.literal("value")]),
                  lookup: z
                    .object({ path: z.string(), match: z.string(), show: z.string() })
                    .optional(),
                }),
                z.object({
                  title: z.record(z.string(), z.string()),
                  text: z.record(z.string(), z.string()),
                }),
              ]),
            )
            .min(1),
        })
        .optional(),
    })
    .optional(),
};

/** `/billing`, `/pay/v2`: literal segments only, no parameter, no trailing slash. */
export const BASE_ADDRESS = /^\/[A-Za-z0-9_-]+(\/[A-Za-z0-9_-]+)*$/;

const lockedExtension = z.object({
  ...lockedRelations,
  id: z.string(),
  version: z.string(),
  settings: z.record(z.string(), z.union([z.boolean(), z.string()])),
  /** The key of the plan applied. */
  plan: z.string(),
  apps: z.array(z.string()),
  source: z.object({ repository: z.string(), folder: z.string(), commit: z.string() }),
  /** The files of its package, as the plan copied them: what a removal takes away. */
  files: z.array(z.string()),
  tables: z.array(z.object({ name: z.string(), file: z.string() })),
  /**
   * `generate`: the random bytes of a secret the project generates where the tool runs it.
   * `default`: that of a variable which is no secret, null when it has none; a lock written before
   * it was recorded says nothing.
   */
  env: z.array(
    z.object({
      name: z.string(),
      secret: z.boolean(),
      generate: z.int().optional(),
      default: z.string().nullable().optional(),
    }),
  ),
  /**
   * The secret columns of its tables, as its manifest says (file of the table → keys of the
   * columns). Absent in a lock written before: see `secretColumnsOf`.
   */
  secretColumns: z.record(z.string(), z.array(z.string())).optional(),
  routes: z.array(z.object({ method: z.string(), path: z.string(), file: z.string() })),
  providers: z.array(z.object({ kind: z.string(), name: z.string(), file: z.string() })),
  nodes: z.array(z.object({ file: z.string(), category: z.string() })),
  /** What it plugs into the hook points of its applications (ADR 0076); absent when nothing. */
  hooks: z
    .array(
      z.object({ at: z.string(), file: z.string(), order: z.enum(["first", "last"]).optional() }),
    )
    .optional(),
  /**
   * Its events, by their file, with the text each is shown by; absent when none (ADR 0097). A file in
   * `kept/` is one a release dropped and the project still used: declared, and sent by nobody.
   */
  events: z.array(z.object({ file: z.string(), label: z.string() })).optional(),
  /** Its workflows, by their file, with the text each is shown by; absent when none (ADR 0097). */
  workflows: z
    .array(
      z.object({
        file: z.string(),
        label: z.string(),
        /** It starts at a time: the engine of the project has to know schedules. */
        scheduled: z.literal(true).optional(),
        /** Raised by the tool when the runs under way cannot go on with the new code; 1 when absent. */
        version: z.int().min(2).optional(),
      }),
    )
    .optional(),
  /**
   * The code of its former versions, kept in `kept/` for the runs they started. One with no workflow
   * of its name above is of a workflow a release dropped: its runs end, and nothing starts it.
   */
  keptWorkflows: z
    .array(
      z.object({
        name: z.string(),
        version: z.int().positive(),
        file: z.string(),
        label: z.string(),
      }),
    )
    .optional(),
  /** The types it brings for the tables of the project, by their file; absent when none (ADR 0100). */
  types: z.array(z.object({ file: z.string(), ...typeFields })).optional(),
  /** The columns it asks of the table of the people; absent when it does not use that table. */
  people: z.array(needSchema).optional(),
  /**
   * The workflows of the project it runs in the request, by slug; absent when none (ADR 0097). An
   * application that has it needs the workflow engine.
   */
  calls: z.array(z.string()).optional(),
  /**
   * The elements an older tool let the developer turn off (ADR 0097), by id; absent when none. Read
   * only: nothing writes it any more, and the next update of the extension closes the routes in it
   * (`apply.ts`) and forgets the rest. Kept in the format so that a lock that has it is still read
   * and no route comes back unseen.
   */
  off: z.array(z.string()).optional(),
  /**
   * The services it brings (ADR 0110), by their whole name (`acme--payment.payment`), each with its
   * file and the text it is shown by; absent when none.
   */
  brings: z
    .array(z.object({ service: z.string(), file: z.string(), label: z.string() }))
    .optional(),
  /** The services it asks of the project, by name (ADR 0104); absent when none. */
  asks: z.array(z.string()).optional(),
  /** Those of them the project agreed to: a call to any other fails. */
  allows: z.array(z.string()).optional(),
  /** Those it can answer, with the file that does; it answers one only if `services` names it. */
  answers: z.array(z.object({ service: z.string(), file: z.string() })).optional(),
  /** The checks of its own rules that run with those of the project; absent when none (ADR 0092). */
  checks: z.array(z.object({ file: z.string() })).optional(),
  /**
   * Its settings kept in a variable, by name, which the short writing reads as any other (ADR 0096):
   * how the SDK reads each. Absent for an extension of the older writing, which reads `env` itself.
   */
  variables: z
    .record(
      z.string(),
      z.object({
        env: z.string(),
        type: z.enum(["string", "number", "secret"]),
        default: z.union([z.string(), z.number()]).optional(),
        length: z.int().optional(),
      }),
    )
    .optional(),
  /** What the person changed on its routes, by `METHOD /path`: kept through its updates. */
  overrides: z.record(z.string(), routeOverride),
  /**
   * The address its routes are all mounted under, after the global prefix of the project
   * (`/billing`); absent when it has none. Kept through its updates (ADR 0103).
   */
  baseAddress: z.string().regex(BASE_ADDRESS).optional(),
});
export type LockedExtension = z.infer<typeof lockedExtension>;

export const lockSchema = z.object({
  /**
   * 2 as soon as an extension has a hook, 3 with relations, 4 with a check, 5 with variables, 6 with an
   * event or a workflow (ADR 0097), 7 with a base address (ADR 0103), 8 with a workflow call (ADR
   * 0097), 9 with a service (ADR 0104), 10 with what it asks of the tables (ADR 0100), 11 with an element turned off
   * (ADR 0097), 12 with the workflow « New person », 13 with
   * a service an extension brings (ADR 0110), 14 with a route closed (ADR 0051): a tool from
   * before them refuses the file, where it would drop what it does not know as it writes it back.
   */
  version: z.union([
    z.literal(1),
    z.literal(2),
    z.literal(3),
    z.literal(4),
    z.literal(5),
    z.literal(6),
    z.literal(7),
    z.literal(8),
    z.literal(9),
    z.literal(10),
    z.literal(11),
    z.literal(12),
    z.literal(13),
    z.literal(14),
  ]),
  extensions: z.record(z.string(), lockedExtension),
  /**
   * Who answers each service for the whole project (ADR 0104): the key of an extension, or
   * `project` for its own code. A service that is not there has nobody.
   */
  services: z.record(z.string(), z.string()).optional(),
  /**
   * The tables of modules removed without their data (ADR 0051), by slug: their declarations live
   * on in `packages/db/src/kept/<slug>/`, so the next migration drops nothing. Added again, the
   * module takes them back.
   */
  kept: z
    .record(
      z.string(),
      z.object({
        tables: z.array(z.object({ name: z.string(), file: z.string() })),
        /** Its secret columns when it went, kept with the tables: the rows are still there. */
        secretColumns: z.record(z.string(), z.array(z.string())).optional(),
      }),
    )
    .optional(),
  /**
   * The last number of each workflow the project no longer has, by extension then by name (ADR 0097):
   * the engine only ever raises the version it starts, so one that comes back takes the next.
   */
  workflowVersions: z.record(z.string(), z.record(z.string(), z.int().positive())).optional(),
  /** The workflow « New person » written once in the project (ADR 0100): the project's, kept when they go. */
  newPerson: z.object({ file: z.string() }).optional(),
});
export type Lock = z.infer<typeof lockSchema>;

export const emptyLock = (): Lock => ({ version: 1, extensions: {} });

/** The lock file of a project, empty when it has none. */
export function readLock(text: string | undefined): Lock {
  return text === undefined ? emptyLock() : lockSchema.parse(JSON.parse(text));
}

/** Whether an extension of the lock says how it knows others, or was brought by one (ADR 0091). */
export const hasRelations = (locked: LockedExtension) =>
  locked.reason === "dependency" ||
  locked.removal !== undefined ||
  [locked.provides, locked.requires, locked.conflicts, locked.integrates].some(
    (list) => (list ?? []).length > 0,
  );

/** The lock file as it is written, at the lowest version that says all it holds. */
export function lockText(lock: Lock) {
  const extensions = Object.values(lock.extensions);
  const some = (holds: (locked: LockedExtension) => readonly unknown[] | undefined) =>
    extensions.some((locked) => (holds(locked) ?? []).length > 0);
  // The highest first: the first that is true is the version.
  const versions: [Lock["version"], boolean][] = [
    [
      14,
      some((locked) =>
        Object.values({ ...locked.overrides }).filter(({ access }) => access === "closed"),
      ),
    ],
    [13, some((locked) => locked.brings)],
    [12, lock.newPerson !== undefined],
    [11, some((locked) => locked.off)],
    [10, extensions.some((locked) => (locked.types ?? locked.people) !== undefined)],
    [
      9,
      Object.keys(lock.services ?? {}).length > 0 ||
        some((locked) => locked.asks ?? locked.answers),
    ],
    [8, some((locked) => locked.calls)],
    [7, extensions.some((locked) => locked.baseAddress !== undefined)],
    [
      6,
      lock.workflowVersions !== undefined ||
        some((locked) => locked.events) ||
        some((locked) => locked.workflows) ||
        some((locked) => locked.keptWorkflows),
    ],
    [5, extensions.some((locked) => locked.variables !== undefined)],
    [4, some((locked) => locked.checks)],
    [3, extensions.some(hasRelations)],
    [2, some((locked) => locked.hooks)],
  ];
  const version = versions.find(([, needed]) => needed)?.[0] ?? 1;
  return `${JSON.stringify({ ...lock, version }, null, 2)}\n`;
}

/** An import of a file of a package, as the project writes it: without its extension. */
export const moduleOf = (slug: string, file: string) =>
  `@repo/${slug}/${file.replace(/\.ts$/, "")}`;
