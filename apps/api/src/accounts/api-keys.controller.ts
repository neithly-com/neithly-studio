import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Req,
  SerializeOptions,
} from "@nestjs/common";
import {
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
} from "@nestjs/swagger";
import {
  type Account,
  apiKeyParams,
  apiKeysSchema,
  createdApiKeySchema,
  newApiKeySchema,
} from "@repo/schemas";
import type { z } from "zod";

import { ApiKeysService } from "#src/accounts/api-keys.service";
import { ForReaders, type SignedInRequest } from "#src/accounts/signed-in.guard";
import { refuse } from "#src/refusals";

/** The account of the browser session: a key never makes or lists keys, which would let a leak spread. */
function ownerOf(request: SignedInRequest): Account {
  if (!request.account) throw refuse.unauthorized("sign_in_first", "Sign in first");
  if (request.viaKey)
    throw refuse.forbidden("api_key_cannot_manage_keys", "An API key cannot manage API keys");
  return request.account;
}

/**
 * The API keys of the person signed in (ADR 0051), whatever their role: they are their own, and
 * a key has no more rights than its account.
 */
@Controller("account/api-keys")
export class ApiKeysController {
  constructor(@Inject(ApiKeysService) private readonly keys: ApiKeysService) {}

  @Get()
  @ForReaders()
  @SerializeOptions({ schema: apiKeysSchema })
  @ApiOkResponse({ standardSchema: apiKeysSchema.meta({ id: "ApiKeys" }) })
  @ApiForbiddenResponse({ description: "The request came with an API key" })
  async listApiKeys(@Req() request: SignedInRequest) {
    return { apiKeys: await this.keys.list(ownerOf(request)) };
  }

  /** Its text is in the answer, and nowhere else: it is shown once. */
  @Post()
  @ForReaders()
  @SerializeOptions({ schema: createdApiKeySchema })
  @ApiCreatedResponse({ standardSchema: createdApiKeySchema.meta({ id: "CreatedApiKey" }) })
  @ApiForbiddenResponse({ description: "The request came with an API key" })
  async createApiKey(
    @Body({ schema: newApiKeySchema }) body: z.output<typeof newApiKeySchema>,
    @Req() request: SignedInRequest,
  ) {
    return this.keys.create(ownerOf(request), body);
  }

  @Delete(":apiKeyId")
  @ForReaders()
  @HttpCode(204)
  @ApiNoContentResponse({ description: "The key is revoked: it opens nothing any more" })
  @ApiNotFoundResponse({ description: "The account has no such key" })
  @ApiForbiddenResponse({ description: "The request came with an API key" })
  async revokeApiKey(
    @Param({ schema: apiKeyParams }) { apiKeyId }: z.output<typeof apiKeyParams>,
    @Req() request: SignedInRequest,
  ) {
    if (!(await this.keys.revoke(ownerOf(request), apiKeyId))) {
      throw refuse.notFound("no_such_api_key", "No such API key");
    }
  }
}
