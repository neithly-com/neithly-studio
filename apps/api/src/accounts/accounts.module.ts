import { Global, Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";

import { AccountsController } from "#src/accounts/accounts.controller";
import { AccountsService } from "#src/accounts/accounts.service";
import { ApiKeysController } from "#src/accounts/api-keys.controller";
import { ApiKeysService } from "#src/accounts/api-keys.service";
import { GithubClient } from "#src/accounts/github-client";
import { GithubController } from "#src/accounts/github.controller";
import { GithubService } from "#src/accounts/github.service";
import { PasskeysController } from "#src/accounts/passkeys.controller";
import { PasskeysService } from "#src/accounts/passkeys.service";
import { PeopleController } from "#src/accounts/people.controller";
import { PeopleService } from "#src/accounts/people.service";
import { SessionReader, SignedInGuard } from "#src/accounts/signed-in.guard";

/** Global: the relay of the language server asks the session of its WebSocket too. */
@Global()
@Module({
  controllers: [
    AccountsController,
    ApiKeysController,
    GithubController,
    PasskeysController,
    PeopleController,
  ],
  providers: [
    AccountsService,
    ApiKeysService,
    GithubClient,
    GithubService,
    PasskeysService,
    PeopleService,
    SessionReader,
    { provide: APP_GUARD, useClass: SignedInGuard },
  ],
  exports: [SessionReader],
})
export class AccountsModule {}
