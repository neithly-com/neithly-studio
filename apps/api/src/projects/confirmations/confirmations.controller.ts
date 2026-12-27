import { applyDecorators, Controller, Inject, Param } from "@nestjs/common";
import { ApiParam, ApiTags } from "@nestjs/swagger";
import {
  type Account,
  type ConfirmationParams,
  confirmationParamsSchema,
  confirmationSchema,
  confirmationsSchema,
} from "@repo/schemas";

import { Confirmations } from "#src/projects/confirmations/confirmations.service";
import { Owner, Route } from "#src/routes/route";

const returns = { schema: confirmationSchema, id: "Confirmation", status: 200 } as const;
const errors = {
  400: "An id that is no uuid",
  404: "No such project, or no such request of this account",
};

const OnARequest = () =>
  applyDecorators(
    ...["projectId", "confirmationId"].map((name) =>
      ApiParam({ name, required: true, schema: { type: "string", format: "uuid" } }),
    ),
  );

/**
 * What an API key asks of its person (ADR 0111). Answering is not for a key, or an assistant would
 * authorise itself: only the account of the key, signed in to the console, does. The requests are
 * under their project, so that the guard asks each time whether the account still reaches it.
 */
@ApiTags("projects")
@Controller()
export class ConfirmationsController {
  constructor(@Inject(Confirmations) private readonly confirmations: Confirmations) {}

  /** Those the account has to answer, of all its projects: the banner of the console. */
  @Route.get("confirmations", {
    noKeys: true,
    returns: { schema: confirmationsSchema, id: "Confirmations" },
  })
  listConfirmations(@Owner() account: Account) {
    return this.confirmations.waiting(account);
  }

  /** How a request stands, for the assistant that asked it. */
  @Route.get("projects/:projectId/confirmations/:confirmationId", { returns, errors })
  @OnARequest()
  readConfirmation(
    @Owner() account: Account,
    @Param({ schema: confirmationParamsSchema }) { projectId, confirmationId }: ConfirmationParams,
  ) {
    return this.confirmations.read(account, projectId, confirmationId);
  }

  /** Makes the action it asks, once, if it is still the one that was read. */
  @Route.post("projects/:projectId/confirmations/:confirmationId/authorize", {
    noKeys: true,
    returns,
    errors,
  })
  @OnARequest()
  authorizeConfirmation(
    @Owner() account: Account,
    @Param({ schema: confirmationParamsSchema }) { projectId, confirmationId }: ConfirmationParams,
  ) {
    return this.confirmations.authorize(account, projectId, confirmationId);
  }

  /** Nothing is done, and the assistant is told. */
  @Route.post("projects/:projectId/confirmations/:confirmationId/refuse", {
    noKeys: true,
    returns,
    errors,
  })
  @OnARequest()
  refuseConfirmation(
    @Owner() account: Account,
    @Param({ schema: confirmationParamsSchema }) { projectId, confirmationId }: ConfirmationParams,
  ) {
    return this.confirmations.refuse(account, projectId, confirmationId);
  }
}
