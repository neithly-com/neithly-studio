import { randomUUID } from "node:crypto";
import type { IncomingMessage } from "node:http";

import {
  applyDecorators,
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  ForbiddenException,
  Global,
  Inject,
  Injectable,
  Module,
  type OnModuleInit,
  Optional,
  SetMetadata,
  UnauthorizedException,
  UseGuards,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { ApiBearerAuth } from "@nestjs/swagger";
import { authUsersTable, type Db, type Role, ROLES } from "@repo/db";
import { eq, getTableName } from "drizzle-orm";

import { DB } from "#src/database";

/** Read from the table: `Role | null` written here would be `never | null` in a project with no role. */
type RoleOrNone = (typeof authUsersTable.$inferSelect)["role"];

/** Who calls a route that asks for a signed-in user, as its workflow gets it. */
export interface CurrentUser {
  id: string;
  /** As the sign-in module says it: null when it says none. */
  name: string | null;
  role: RoleOrNone;
}

/** What a sign-in module recognised in a request, and the extension it is part of. */
interface SignedIn {
  user: { id: string; [more: string]: unknown };
  extension: string;
}
interface Refused {
  refused: { status: 401 | 403; message: string };
}

/** A person as the project knows them, in `auth_users` or in its own table of type Users. */
interface Person {
  id: string;
  name: string | null;
  /** None in a table of the project: roles come from the Permissions core there. */
  role: RoleOrNone;
  blocked: boolean;
}

/** The table of type Users of the project (ADR 0100), by the names of its columns in the database. */
interface TypedPeople {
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
interface ExtensionUsers {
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
const EXTENSION_USERS = Symbol.for("nocode.extension-users");

/** Says on whose behalf the test mode calls a route: by a word of `People.lend`, never by an id. */
export const TEST_CALLER_HEADER = "x-test-caller";

/** Where the test mode finds who lends it a person: `test.controller.ts` asks for the same symbol. */
const TEST_CALLERS = Symbol.for("nocode.test-callers");
/** Where the page of the tables finds which one holds the people: `data.controller.ts` asks for it. */
const PEOPLE_TABLE = Symbol.for("nocode.people");

/**
 * What the project knows of the people who sign in: their role, and whether they are blocked. They
 * are in the table that has the type Users (ADR 0100); with none, in `auth_users`.
 */
@Injectable()
export class People implements OnModuleInit {
  /** The people the test mode calls a route as, by the word each request carries. */
  private readonly lent = new Map<string, string>();
  /** The person each request was lent: `@ForUser()` on a controller and on its route asks twice. */
  private readonly lentTo = new WeakMap<IncomingMessage, string>();

  constructor(
    @Inject(DB) private readonly db: Db,
    @Optional() @Inject(EXTENSION_USERS) private readonly extensions?: ExtensionUsers,
  ) {}

  /** The routes of the extensions that ask for a user follow the same table. */
  onModuleInit() {
    this.extensions?.checkPeople((signedIn) => this.check(signedIn));
  }

  /**
   * The headers of one request made as a person, without their token, and what ends them. Only the
   * test mode asks for them, behind its key. The word cannot be guessed, stays in this process and
   * serves one request: a client that sends the header is no one.
   */
  async lend(id: string) {
    if (!(await this.find(id))) return null;
    const word = randomUUID();
    this.lent.set(word, id);
    return { headers: { [TEST_CALLER_HEADER]: word }, end: () => this.lent.delete(word) };
  }

  /** The table that holds the people, and its columns, for the console. */
  table(): TypedPeople["table"] {
    const typed = this.extensions?.people?.();
    if (typed?.own) return typed.table;
    const { id, name, blocked } = authUsersTable;
    return {
      name: getTableName(authUsersTable),
      id: id.name,
      displayName: [name.name],
      blocked: [blocked.name],
    };
  }

  /** Whether the people are in a table of the project, which has no `role` for the tool to write. */
  inOwnTable() {
    return this.extensions?.people?.()?.own === true;
  }

  /**
   * Gives a person a role through the Permissions core when it is installed (ADR 0092): true when it
   * did, false when the application keeps roles in `auth_users.role`. Throws the core's sentence when
   * the role does not exist.
   */
  async giveRole(id: string, role: string | null) {
    return (await this.extensions?.setRoleOf?.(id, role)) === true;
  }

  /** True when roles come from the Permissions core, so the column says nothing. */
  async usesCore(id: string) {
    return (await this.extensions?.roleOf?.(id).catch(() => null)) !== undefined;
  }

  /** The role a person has now, from the core when it is installed, else from the table. */
  async roleNow(id: string): Promise<string | null> {
    const person = await this.find(id);
    if (!person) return null;
    const access = await this.accessOf({ ...person, blocked: false });
    return "refused" in access ? null : access.role;
  }

  /** Who a request comes from, or why it is refused. */
  async callerOf(request: IncomingMessage): Promise<CurrentUser | Refused> {
    const lent = this.lentTo.get(request) ?? this.takeLent(request);
    if (lent !== undefined) {
      const person = await this.find(lent);
      return person ? this.accessOf(person) : refuse(401, "This route needs a signed-in user");
    }
    const signedIn = this.extensions?.recognised
      ? await this.extensions.recognised(request)
      : await this.extensions?.signedInOf(request);
    return signedIn ? this.check(signedIn) : refuse(401, "This route needs a signed-in user");
  }

  /** Read at each call, never kept: a role taken away or a person blocked counts at once. */
  private async check({ user, extension }: SignedIn): Promise<CurrentUser | Refused> {
    const typed = this.extensions?.people?.();
    if (typed?.own) {
      // The id 5 of an extension that keeps its own accounts is not the row 5 of the project.
      if (!typed.isAskedBy(extension)) {
        return refuse(401, "This account comes from another sign-in method");
      }
      const person = await this.find(user.id);
      return person ? this.accessOf(person) : refuse(401, "This account no longer exists");
    }
    const name = typeof user.name === "string" ? user.name : null;
    const person = (await this.findCopied(user.id)) ?? (await this.add(user.id, extension, name));
    // Two modules may give the same id to two people: the first one keeps it.
    if (person?.provider !== extension) {
      return refuse(401, "This account comes from another sign-in method");
    }
    if (name !== null && name !== person.name && !person.blocked) {
      await this.db.update(authUsersTable).set({ name }).where(eq(authUsersTable.id, user.id));
    }
    return this.accessOf({ ...person, name: name ?? person.name });
  }

  /**
   * A person as a workflow gets them, unless they are blocked. With the Permissions core the role is
   * the one it says, read at each call; if it cannot answer, the person has none, which closes and
   * never opens (ADR 0092). With no core, the role of `auth_users.role`, as before.
   */
  private async accessOf(person: Person): Promise<CurrentUser | Refused> {
    if (person.blocked) return refuse(403, "This account is blocked");
    const given = await this.extensions?.roleOf?.(person.id).catch(() => null);
    const role = given === undefined ? known(person.role) : (given as RoleOrNone);
    return { id: person.id, name: person.name, role };
  }

  /** The person whose word a request carries, which no other request can use from then on. */
  private takeLent(request: IncomingMessage) {
    const word = String(request.headers[TEST_CALLER_HEADER]);
    const lent = this.lent.get(word);
    if (lent === undefined) return undefined;
    this.lent.delete(word);
    this.lentTo.set(request, lent);
    return lent;
  }

  /** No one when the row is gone, whatever the sign-in still says. */
  async find(id: string): Promise<Person | undefined> {
    const typed = this.extensions?.people?.();
    if (!typed?.own) return this.findCopied(id);
    const person = await typed.find(id);
    return person && { ...person, role: null };
  }

  /**
   * Blocks a person, or lets them in again, in every column that says so: undefined for no one. Asked
   * only where `table()` names such a column.
   */
  async block(id: string, blocked: boolean): Promise<Person | undefined> {
    const typed = this.extensions?.people?.();
    // With `auth_users`, an extension may have linked another column of it than its own.
    const linked = typed && typed.table.blocked.length > 0 && (await typed.block(id, blocked));
    if (typed?.own) return linked ? { ...linked, role: null } : undefined;
    await this.db.update(authUsersTable).set({ blocked }).where(eq(authUsersTable.id, id));
    return this.findCopied(id);
  }

  /** A person of `auth_users`, blocked too when a column an extension linked there says so. */
  private async findCopied(id: string) {
    const [person] = await this.db.select().from(authUsersTable).where(eq(authUsersTable.id, id));
    if (!person || person.blocked) return person;
    const typed = await this.extensions?.people?.()?.find(id);
    return typed?.blocked ? { ...person, blocked: true } : person;
  }

  /**
   * At their first call, without a role. Two first calls at once make one row. A person made again
   * (their row was deleted, and the sign-in gives the same id) must not take back what an extension
   * kept under that id, a role, a profile, a group: the extensions clear it (`api.person-created@1`)
   * BEFORE the row is made, so that no call ever finds the row while the old rights are still there,
   * and a crash between the two leaves no row to let them back in. Clearing is idempotent: two
   * first calls at once both clear. If an extension cannot, the call fails and the next one tries again.
   */
  private async add(id: string, provider: string, name: string | null) {
    await this.extensions?.personCreated?.({ id, provider, name });
    await this.db.insert(authUsersTable).values({ id, provider, name }).onConflictDoNothing();
    return this.findCopied(id);
  }
}

const refuse = (status: 401 | 403, message: string): Refused => ({ refused: { status, message } });

/** A role taken off the list of the project is none, whoever still has it in the table. */
const known = (role: RoleOrNone) =>
  role !== null && (ROLES as readonly string[]).includes(role) ? role : null;

type RequestOfUser = IncomingMessage & { currentUser?: CurrentUser };

const ACCEPTED_ROLES = "nocode:accepted-roles";

/** Lets a signed-in person in, if they have one of the roles the route names, when it names some. */
@Injectable()
export class UserGuard implements CanActivate {
  constructor(
    @Inject(People) private readonly people: People,
    @Inject(Reflector) private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<RequestOfUser>();
    const caller = await this.people.callerOf(request);
    if ("refused" in caller) {
      const { status, message } = caller.refused;
      throw status === 401 ? new UnauthorizedException(message) : new ForbiddenException(message);
    }
    // Those of the route, or of its controller when the route names none.
    const roles = this.reflector.getAllAndOverride<readonly Role[] | undefined>(ACCEPTED_ROLES, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (roles && (caller.role === null || !roles.includes(caller.role))) {
      // Said so that the person knows what to ask for, and of whom (D6, campaign 3): a role is
      // given by an administrator of the application, and is none until then.
      const needs = `needs the role ${roles.join(" or ")}`;
      throw new ForbiddenException(
        caller.role === null
          ? `This account has no role yet and this route ${needs}: ask an administrator of the application to give it one`
          : `This account has the role ${String(caller.role)}, and this route ${needs}`,
      );
    }
    request.currentUser = caller;
    return true;
  }
}

/**
 * On a route, or on a controller for all of its routes: only a signed-in user gets an answer,
 * whatever the sign-in module. With `roles`, only one who has any of them.
 */
export const ForUser = ({ roles }: { roles?: readonly [Role, ...Role[]] } = {}) =>
  applyDecorators(SetMetadata(ACCEPTED_ROLES, roles), UseGuards(UserGuard), ApiBearerAuth());

/** The signed-in user of a route marked `@ForUser()`, to give to its workflow. */
export const Caller = createParamDecorator((_data: undefined, context: ExecutionContext) => {
  const { currentUser } = context.switchToHttp().getRequest<RequestOfUser>();
  // Never an empty caller: the route would run as if someone had been checked.
  if (!currentUser) throw new Error("@Caller() is on a route without @ForUser()");
  return currentUser;
});

/** Global: the guard is used by the controllers of every module. */
@Global()
@Module({
  providers: [
    People,
    { provide: TEST_CALLERS, useExisting: People },
    { provide: PEOPLE_TABLE, useExisting: People },
  ],
  exports: [People, TEST_CALLERS, PEOPLE_TABLE],
})
export class UserAccessModule {}
