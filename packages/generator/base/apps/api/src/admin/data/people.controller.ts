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
 * The access of a person who signs in to the APIs (revision 25): their role, and whether they are
 * blocked. ADMIN_DATA_WRITES does not close it, unlike the rows of the tables: a role is given in
 * production without opening every table. Whoever has the admin key may give any role.
 */
@ApiTags("admin")
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: "No key, or another one than ADMIN_API_KEY" })
@ApiNotFoundResponse({ description: "No such person, or no ADMIN_API_KEY: closed" })
@UseGuards(AdminKeyGuard)
@Controller("admin/v1/people")
export class AdminPeopleController {
  constructor(@Inject(DB) private readonly db: Db) {}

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
    if (typeof role === "string" && !isRole(role)) {
      throw new BadRequestException(`No role ${role} in the code of the project`);
    }
    const [person] = await this.db
      .update(authUsersTable)
      .set({ role, blocked })
      .where(eq(authUsersTable.id, id))
      .returning({
        id: authUsersTable.id,
        role: authUsersTable.role,
        blocked: authUsersTable.blocked,
      });
    if (!person) throw new NotFoundException("No such person");
    return person;
  }
}
