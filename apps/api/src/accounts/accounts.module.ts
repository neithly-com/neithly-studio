import { Global, Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";

import { AccountsController } from "#src/accounts/accounts.controller";
import { AccountsService } from "#src/accounts/accounts.service";
import { PeopleController } from "#src/accounts/people.controller";
import { PeopleService } from "#src/accounts/people.service";
import { SessionReader, SignedInGuard } from "#src/accounts/signed-in.guard";

/** Global: the relay of the language server asks the session of its WebSocket too. */
@Global()
@Module({
  controllers: [AccountsController, PeopleController],
  providers: [
    AccountsService,
    PeopleService,
    SessionReader,
    { provide: APP_GUARD, useClass: SignedInGuard },
  ],
  exports: [SessionReader],
})
export class AccountsModule {}
