import {
  Module,
  StandardSchemaSerializerInterceptor,
  StandardSchemaValidationPipe,
} from "@nestjs/common";
import { APP_INTERCEPTOR, APP_PIPE } from "@nestjs/core";
import { TerminusModule } from "@nestjs/terminus";
import { createLoggerOptions } from "@repo/logger";
import { LoggerModule } from "nestjs-pino";

import { BranchIndexController } from "#src/branch-index.controller";
import { type AppEnv, ENV, EnvModule } from "#src/env";
import { HealthController } from "#src/health.controller";
import { LanguageServerGateway } from "#src/language-servers/language-server.gateway";
import { PackagesController } from "#src/packages/packages.controller";
import { PackagesService } from "#src/packages/packages.service";
import { SecretGuard } from "#src/secret";
import { ToolchainsController } from "#src/toolchains/toolchains.controller";
import { WorkspacesController } from "#src/workspaces.controller";
import { WorkspacesService } from "#src/workspaces.service";

@Module({
  imports: [
    EnvModule,
    LoggerModule.forRootAsync({
      inject: [ENV],
      useFactory: (env: AppEnv) => ({ pinoHttp: createLoggerOptions(env.LOG_LEVEL) }),
    }),
    TerminusModule,
  ],
  controllers: [
    HealthController,
    WorkspacesController,
    BranchIndexController,
    ToolchainsController,
    PackagesController,
  ],
  providers: [
    WorkspacesService,
    PackagesService,
    LanguageServerGateway,
    SecretGuard,
    // @Body({ schema }) validates, @SerializeOptions({ schema }) shapes responses.
    { provide: APP_PIPE, useValue: new StandardSchemaValidationPipe() },
    { provide: APP_INTERCEPTOR, useClass: StandardSchemaSerializerInterceptor },
  ],
})
export class AppModule {}
