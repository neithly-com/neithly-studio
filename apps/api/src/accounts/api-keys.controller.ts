import { Body, Controller, Inject, Param } from "@nestjs/common";
import {
  type Account,
  apiKeyParams,
  type ApiKeyParams,
  apiKeysSchema,
  createdApiKeySchema,
  type NewApiKey,
  newApiKeySchema,
} from "@repo/schemas";

import { ApiKeysService } from "#src/accounts/api-keys.service";
import { refuse } from "#src/refusals";
import { Owner, Route } from "#src/routes/route";

/** A key never makes or lists keys, which would let a leak spread. */
const KEYS_REFUSED = {
  code: "api_key_cannot_manage_keys",
  message: "An API key cannot manage API keys",
};
const FROM_A_KEY = { 403: "The request came with an API key" };

/**
 * The API keys of the person signed in (ADR 0051), whatever their role: they are their own, and
 * a key has no more rights than its account.
 */
@Controller("account/api-keys")
export class ApiKeysController {
  constructor(@Inject(ApiKeysService) private readonly keys: ApiKeysService) {}

  @Route.get(undefined, {
    access: "reader",
    returns: { schema: apiKeysSchema, id: "ApiKeys" },
    errors: FROM_A_KEY,
  })
  async listApiKeys(@Owner({ refuseKey: KEYS_REFUSED }) owner: Account) {
    return { apiKeys: await this.keys.list(owner) };
  }

  /** Its text is in the answer, and nowhere else: it is shown once. */
  @Route.post(undefined, {
    access: "reader",
    returns: { schema: createdApiKeySchema, id: "CreatedApiKey" },
    errors: FROM_A_KEY,
  })
  async createApiKey(
    @Body({ schema: newApiKeySchema }) body: NewApiKey,
    @Owner({ refuseKey: KEYS_REFUSED }) owner: Account,
  ) {
    return this.keys.create(owner, body);
  }

  @Route.delete(":apiKeyId", {
    access: "reader",
    returns: { none: "The key is revoked: it opens nothing any more" },
    errors: { 404: "The account has no such key", ...FROM_A_KEY },
  })
  async revokeApiKey(
    @Param({ schema: apiKeyParams }) { apiKeyId }: ApiKeyParams,
    @Owner({ refuseKey: KEYS_REFUSED }) owner: Account,
  ) {
    if (!(await this.keys.revoke(owner, apiKeyId))) {
      throw refuse.notFound("no_such_api_key", "No such API key");
    }
  }
}
