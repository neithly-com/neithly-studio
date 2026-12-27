import { z } from "zod";

import { branchNameSchema } from "./repository";

/** What the person changes on a route of a module (ADR 0051): kept apart from its files. */
export const routeOverrideSchema = z.object({
  path: z
    .string()
    .regex(/^\/[A-Za-z0-9/:_.-]*$/)
    .max(200)
    .optional(),
  access: z
    .union([
      z.enum(["public", "key", "user", "closed"]),
      z.object({
        role: z
          .string()
          .regex(/^[a-z][a-z0-9_-]*$/)
          .max(40),
      }),
    ])
    .optional(),
  /** Its own limit; null for none. */
  rateLimit: z
    .object({
      requests: z.int().min(1).max(100_000),
      seconds: z.int().min(1).max(86_400),
    })
    .nullable()
    .optional(),
});

/** The overrides of the routes of a module on a branch, by `METHOD /path` as it says them. */
export const setRouteOverridesSchema = z.object({
  branch: branchNameSchema,
  overrides: z.record(z.string().max(220), routeOverrideSchema),
});
export type SetRouteOverrides = z.infer<typeof setRouteOverridesSchema>;

/**
 * What a plan does with what the project set on the routes of the extensions. `kept`: the route is
 * still there, with it. `closed`: the route arrives with this plan and may replace `from`, on which
 * the project had set the access and the rate limit beside; it answers nobody until a person chooses
 * (`openRoutes`). As loose as the lock file, which a person may edit.
 */
export const routeSettingsSchema = z.array(
  z.object({
    /** The extension, by its key. */
    extension: z.string(),
    name: z.string(),
    /** `METHOD /path`, as the version written says it. */
    route: z.string(),
    state: z.enum(["kept", "closed"]),
    from: z.string().nullable(),
    /** Who may call it as its author wrote it: null when it is kept, or when it cannot be told. */
    own: z.enum(["public", "key", "user"]).nullable(),
    access: z
      .union([z.enum(["public", "key", "user", "closed"]), z.object({ role: z.string() })])
      .optional(),
    /** Null when the project had taken the limit away. */
    rateLimit: z.object({ requests: z.number(), seconds: z.number() }).nullable().optional(),
  }),
);
export type RouteSettings = z.infer<typeof routeSettingsSchema>;

/**
 * What a person chose for the routes that come closed, by the key of their extension, then by
 * `METHOD /path`: the settings of the route it may replace, or what the extension says. One left out
 * stays closed. Only the console sends it.
 */
export const openRoutesSchema = z.record(
  z.string().max(100),
  z.record(z.string().max(220), z.enum(["before", "extension"])),
);
