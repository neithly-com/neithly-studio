import {
  Body,
  ConflictException,
  Controller,
  Get,
  HttpCode,
  Inject,
  NotFoundException,
  Post,
  Query,
  SerializeOptions,
  UseGuards,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from "@nestjs/swagger";
import { z } from "zod";

import { AdminKeyGuard } from "#src/admin/admin.guard";
import { People } from "#src/apps/user.guard";

const label = z.object({ en: z.string(), fr: z.string() });
const personQuery = z.object({ id: z.string().min(1).max(500) });
const actionBody = z
  .strictObject({
    id: z.string().min(1).max(500),
    /** The key of the extension in the project: `neithly-com--basic-auth`. */
    extension: z.string().min(1).max(200),
    action: z.string().min(1).max(100),
  })
  .meta({ id: "AdminPersonAction" });

const extensionsResponse = z
  .object({
    person: z.object({ id: z.string(), name: z.string().nullable() }),
    extensions: z.array(
      z.object({
        extension: z.string(),
        status: label.nullable(),
        detail: label.nullable(),
        failed: z.boolean(),
        actions: z.array(
          z.object({
            key: z.string(),
            name: label,
            allows: z.array(label).readonly(),
            keeps: z.array(label).readonly(),
          }),
        ),
      }),
    ),
  })
  .meta({ id: "AdminPersonExtensions" });
const doneResponse = z
  .object({ status: label.nullable(), detail: label.nullable(), copy: z.string().nullable() })
  .meta({ id: "AdminPersonActionDone" });

/**
 * What the extensions know of a person, and what each can do for them (revision 31, ADR 0100): the
 * tab « Extensions » of their row. As the access of a person, ADMIN_DATA_WRITES does not close it. The
 * tool is the one that asks an Admin for an action in Production, and that writes who did it.
 */
@ApiTags("admin")
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: "No key, or another one than ADMIN_API_KEY" })
@ApiNotFoundResponse({ description: "No such person or action, or no ADMIN_API_KEY: closed" })
@UseGuards(AdminKeyGuard)
@Controller("admin/v1/people")
export class AdminPersonExtensionsController {
  constructor(@Inject(People) private readonly people: People) {}

  @Get("extensions")
  @SerializeOptions({ schema: extensionsResponse })
  @ApiOkResponse({ standardSchema: extensionsResponse })
  async adminPersonExtensions(
    @Query({ schema: personQuery }) { id }: z.output<typeof personQuery>,
  ) {
    const person = await this.people.find(id);
    if (!person) throw new NotFoundException("No such person");
    return {
      person: { id: person.id, name: person.name },
      extensions:
        (await this.people.extensions?.extensionsOf?.({ id: person.id, name: person.name })) ?? [],
    };
  }

  /** What the action gives to copy is in this answer alone: it is written nowhere. */
  @Post("actions")
  @HttpCode(200)
  @SerializeOptions({ schema: doneResponse })
  @ApiOkResponse({ standardSchema: doneResponse })
  @ApiConflictResponse({ description: "The extension refuses, with its reason" })
  async adminPersonAction(
    @Body({ schema: actionBody }) { id, ...asked }: z.output<typeof actionBody>,
  ) {
    if (!(await this.people.find(id))) throw new NotFoundException("No such person");
    const done = await this.people.extensions?.actOn?.(id, asked);
    if (!done) throw new NotFoundException("No such action");
    if ("refused" in done) throw new ConflictException(done.refused);
    return done;
  }
}
