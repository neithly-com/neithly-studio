import type { IncomingMessage } from "node:http";

import type { authUsersTable } from "@repo/db";

// What the guard of the signed-in user (`user.guard.ts`) asks of the runtime of the extensions.

/** Read from the table: `Role | null` written here would be `never | null` in a project with no role. */
export type RoleOrNone = (typeof authUsersTable.$inferSelect)["role"];

/** What a sign-in module recognised in a request, and the extension it is part of. */
export interface SignedIn {
  user: { id: string; [more: string]: unknown };
  extension: string;
}
export interface Refused {
  refused: { status: 401 | 403; message: string };
}

/** A person as the project knows them, in `auth_users` or in its own table of type Users. */
export interface Person {
  id: string;
  name: string | null;
  /** None in a table of the project: roles come from the Permissions core there. */
  role: RoleOrNone;
  blocked: boolean;
}

/** The table of type Users of the project (ADR 0100), by the names of its columns in the database. */
export interface TypedPeople {
  table: { name: string; id: string; displayName: string[]; blocked: string[] };
  /** False when it is `auth_users`: a caller still gets their row at their first call. */
  own: boolean;
  /** Whether an extension works on that table: the ids it gives are those of its rows. */
  isAskedBy(extension: string): boolean;
  /** No one for an id of the wrong form, without a query. */
  find(id: string): Promise<Omit<Person, "role"> | undefined>;
  /** Writes every column linked as `blocked`. */
  block(id: string, blocked: boolean): Promise<Omit<Person, "role"> | undefined>;
}

/** The part of the runtime of the extensions the guard uses (`@repo/extension-sdk/nestjs`). */
export interface ExtensionUsers {
  signedInOf(request: IncomingMessage): Promise<SignedIn | null>;
  /**
   * The same before the table of type Users is asked, so that the guard says why it refuses, and that
   * table; both absent in a runtime older than the types.
   */
  recognised?(request: IncomingMessage): Promise<SignedIn | null>;
  people?(): TypedPeople | undefined;
  checkPeople(check: (signedIn: SignedIn) => Promise<{ role: RoleOrNone } | Refused>): void;
  /**
   * The role a roles provider gives (hook point `api.roles@1`, ADR 0092): undefined when none is
   * installed, or when the runtime of the project is older than the point and has no such method.
   */
  roleOf?(userId: string): Promise<string | null | undefined>;
  /** Gives a role through the roles provider: false when none is installed. */
  setRoleOf?(userId: string, role: string | null): Promise<boolean>;
  /**
   * Tells the extensions a person was made (hook point `api.person-created@1`), so that they clear
   * what they kept under that id; throws if one could not. Absent in a runtime older than the point.
   */
  personCreated?(person: { id: string; provider: string; name: string | null }): Promise<void>;
}

/**
 * The token of that service, by its name: the package is in the project only once an extension is
 * installed, so nothing is imported from it. Without it no one can sign in, and every call is
 * refused.
 */
export const EXTENSION_USERS = Symbol.for("nocode.extension-users");
