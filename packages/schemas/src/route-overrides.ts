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
      z.enum(["public", "key", "user"]),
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
 * The routes a plan cannot keep what the project set on. Nothing is written until
 * the person accepts each one (`dropRoutes`). As loose as the lock file, which a person may edit.
 */
export const droppedRoutesSchema = z.array(
  z.object({
    /** The extension, by its key. */
    extension: z.string(),
    name: z.string(),
    /** `METHOD /path`, as the version installed says it. */
    route: z.string(),
    access: z.union([z.enum(["public", "key", "user"]), z.object({ role: z.string() })]).optional(),
    /** Null when the project had taken the limit away. */
    rateLimit: z.object({ requests: z.number(), seconds: z.number() }).nullable().optional(),
    /** The project had turned it off: the routes of the new version that may be it, which answer. */
    turnedOff: z.array(z.string()).optional(),
  }),
);
export type DroppedRoutes = z.infer<typeof droppedRoutesSchema>;

/**
 * The routes of `droppedRoutes` a person accepted to go on without, by the key of their extension.
 * With the routes it lists as `turnedOff`. Only the console sends it: one left out refuses the plan.
 */
export const acceptedRoutesSchema = z.record(
  z.string().max(100),
  z.array(z.string().max(220)).max(500),
);
export type AcceptedRoutes = z.infer<typeof acceptedRoutesSchema>;
