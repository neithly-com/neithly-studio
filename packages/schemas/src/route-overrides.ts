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
