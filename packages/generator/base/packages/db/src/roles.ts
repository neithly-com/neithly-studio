/**
 * The roles a person of the project may have: what a route accepts (`@ForUser({ roles })`), and what
 * `auth_users.role` holds. A role taken off this list is no longer one, whoever still has it.
 */
export const ROLES = [] as const satisfies readonly string[];

export type Role = (typeof ROLES)[number];
