import { Global, Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";

import { AccountSettingsController } from "#src/accounts/account-settings.controller";
import { AccountSettingsService } from "#src/accounts/account-settings.service";
import { AccountsController } from "#src/accounts/accounts.controller";
import { AccountsService } from "#src/accounts/accounts.service";
import { ApiKeysController } from "#src/accounts/api-keys.controller";
import { ApiKeysService } from "#src/accounts/api-keys.service";
import { AvatarsService } from "#src/accounts/avatars.service";
import { GithubClient } from "#src/accounts/github-client";
import { GithubController } from "#src/accounts/github.controller";
import { GithubService } from "#src/accounts/github.service";
import { PasskeysController } from "#src/accounts/passkeys.controller";
import { PasskeysService } from "#src/accounts/passkeys.service";
import { PasswordResetsService } from "#src/accounts/password-resets.service";
import { PeopleController } from "#src/accounts/people.controller";
import { PeopleService } from "#src/accounts/people.service";
import { ProjectAccess } from "#src/accounts/project-access";
import { SecurityLog } from "#src/accounts/security-log";
import { SessionReader, SignedInGuard } from "#src/accounts/signed-in.guard";
import { KeyVault } from "#src/projects/repository/key-vault";

/** Global: the relay of the language server asks the session of its WebSocket too, and
 * whoever lists projects asks which ones the account reaches. */
@Global()
@Module({
  controllers: [
    AccountSettingsController,
    AccountsController,
    ApiKeysController,
    GithubController,
    PasskeysController,
    PeopleController,
  ],
  providers: [
    AccountSettingsService,
    AccountsService,
    AvatarsService,
    ApiKeysService,
    GithubClient,
    GithubService,
    KeyVault,
    PasskeysService,
    PasswordResetsService,
    PeopleService,
    ProjectAccess,
    SecurityLog,
    SessionReader,
    { provide: APP_GUARD, useClass: SignedInGuard },
  ],
  exports: [PeopleService, ProjectAccess, SecurityLog, SessionReader],
})
export class AccountsModule {}
