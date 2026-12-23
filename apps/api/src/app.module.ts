import {
  Module,
  StandardSchemaSerializerInterceptor,
  StandardSchemaValidationPipe,
} from "@nestjs/common";
import { APP_FILTER, APP_INTERCEPTOR, APP_PIPE } from "@nestjs/core";
import { createLoggerOptions } from "@repo/logger";
import { LoggerModule } from "nestjs-pino";

import { AccountsModule } from "#src/accounts/accounts.module";
import { DatabaseModule } from "#src/database";
import { DatabaseDownFilter } from "#src/database-down";
import { type ApiEnv, ENV, EnvModule } from "#src/env";
import { ExtensionStoreModule } from "#src/extensions/extension-store.module";
import { ExtensionsModule } from "#src/extensions/extensions.module";
import { HealthModule } from "#src/health/health.module";
import { ProjectsModule } from "#src/projects/projects.module";
import { ToolModule } from "#src/tool/tool.module";
import { ValkeyModule } from "#src/valkey";

@Module({
  imports: [
    EnvModule,
    LoggerModule.forRootAsync({
      inject: [ENV],
      useFactory: (env: ApiEnv) => ({ pinoHttp: createLoggerOptions(env.LOG_LEVEL) }),
    }),
    DatabaseModule,
    ValkeyModule,
    HealthModule,
    AccountsModule,
    ExtensionStoreModule,
    ExtensionsModule,
    ProjectsModule,
    ToolModule,
  ],
  providers: [
    { provide: APP_FILTER, useClass: DatabaseDownFilter },
    { provide: APP_PIPE, useValue: new StandardSchemaValidationPipe() },
    { provide: APP_INTERCEPTOR, useClass: StandardSchemaSerializerInterceptor },
  ],
})
export class AppModule {}
