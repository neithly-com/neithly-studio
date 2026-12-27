import {
  BadRequestException,
  Body,
  Controller,
  Inject,
  NotFoundException,
  Patch,
  SerializeOptions,
  UseGuards,
} from "@nestjs/common";
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from "@nestjs/swagger";
import { authUsersTable, type Db, ROLES } from "@repo/db";
import { eq } from "drizzle-orm";
import { z } from "zod";

import { AdminKeyGuard } from "#src/admin/admin.guard";
import { People } from "#src/apps/user.guard";
import { DB } from "#src/database";

/** Strict: a column this route does not write is refused, not left out in silence. */
const accessBody = z
  .strictObject({
    id: z.string().min(1),
    /** One of ROLES, or null for none. */
    role: z.string().nullable().optional(),
    blocked: z.boolean().optional(),
  })
  .meta({ id: "AdminPersonAccessChange" });

const accessResponse = z
  .object({ id: z.string(), role: z.string().nullable(), blocked: z.boolean() })
  .meta({ id: "AdminPersonAccess" });

const isRole = (role: string): role is never => (ROLES as readonly string[]).includes(role);

/**
 * The access of a person who signs in to the APIs (revision 26): their role, and whether they are
 * blocked. ADMIN_DATA_WRITES does not close it, unlike the rows of the tables: a role is given in
 * production without opening every table. The people are those of the table of type Users (ADR 0100):
 * one of the project has no role but those of the Permissions core, and is blocked by the columns linked
 * to that. Whoever has the admin key may give any role.
 */
@ApiTags("admin")
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: "No key, or another one than ADMIN_API_KEY" })
@ApiNotFoundResponse({ description: "No such person, or no ADMIN_API_KEY: closed" })
@UseGuards(AdminKeyGuard)
@Controller("admin/v1/people")
export class AdminPeopleController {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(People) private readonly people: People,
  ) {}

  /** What is left out stays as it is. */
  @Patch()
  @SerializeOptions({ schema: accessResponse })
  @ApiOkResponse({ standardSchema: accessResponse })
  @ApiBadRequestResponse({ description: "Nothing to change, or a role ROLES does not list" })
  async adminChangePersonAccess(
    @Body({ schema: accessBody }) { id, role, blocked }: z.output<typeof accessBody>,
  ) {
    if (role === undefined && blocked === undefined) {
      throw new BadRequestException("Nothing to change: give role or blocked");
    }
    const known = await this.people.find(id);
    if (!known) throw new NotFoundException("No such person");
    if (blocked !== undefined && this.people.table().blocked.length === 0) {
      throw new BadRequestException("No column of the people says who is blocked");
    }
    if (role !== undefined && this.people.inOwnTable() && !(await this.people.usesCore(id))) {
      throw new BadRequestException("Roles need the extension Permissions: the people have none");
    }
    // Without the core, the roles are those of the code: refuse an unknown one before any write.
    if (typeof role === "string" && !(await this.people.usesCore(id)) && !isRole(role)) {
      throw new BadRequestException(`No role ${role} in the code of the project`);
    }
    // Blocking comes first when both change, unblocking last (the final update below): the core
    // and the table cannot be written in one transaction, and a failed role must leave the person
    // blocked, never unblocked with the old role.
    if (blocked === true && role !== undefined) {
      await this.people.block(id, blocked);
    }
    // With the Permissions core, the roles are its own (ADR 0092): the column is no longer read.
    let viaCore = false;
    if (role !== undefined) {
      try {
        viaCore = await this.people.giveRole(id, role);
      } catch (error) {
        throw new BadRequestException(error instanceof Error ? error.message : "No such role");
      }
    }
    if (role !== undefined && !viaCore) {
      await this.db
        .update(authUsersTable)
        .set({ role: role as never })
        .where(eq(authUsersTable.id, id));
    }
    const person =
      blocked === undefined ? await this.people.find(id) : await this.people.block(id, blocked);
    if (!person) throw new NotFoundException("No such person");
    // The role of the core is the one that counts once it is installed.
    const usesCore = viaCore || (await this.people.usesCore(id));
    return {
      id: person.id,
      role: usesCore ? await this.people.roleNow(id) : person.role,
      blocked: person.blocked,
    };
  }
}
