import {
  Module,
  StandardSchemaSerializerInterceptor,
  StandardSchemaValidationPipe,
} from "@nestjs/common";
import { APP_INTERCEPTOR, APP_PIPE } from "@nestjs/core";
import { createLoggerOptions } from "@repo/logger";
import { LoggerModule } from "nestjs-pino";

import { AccountsModule } from "#src/accounts/accounts.module";
import { DatabaseModule } from "#src/database";
import { type ApiEnv, ENV, EnvModule } from "#src/env";
import { ExtensionStoreModule } from "#src/extensions/extension-store.module";
import { ExtensionsModule } from "#src/extensions/extensions.module";
import { HealthModule } from "#src/health/health.module";
import { ProjectsModule } from "#src/projects/projects.module";
import { ToolModule } from "#src/tool/tool.module";
import { ValkeyModule } from "#src/valkey";
import { WorkflowsModule } from "#src/workflows/workflows.module";

@Module({
  imports: [
    EnvModule,
    LoggerModule.forRootAsync({
      inject: [ENV],
      useFactory: (env: ApiEnv) => ({ pinoHttp: createLoggerOptions(env.LOG_LEVEL) }),
    }),
    DatabaseModule,
    ValkeyModule,
    WorkflowsModule,
    HealthModule,
    AccountsModule,
    ExtensionStoreModule,
    ExtensionsModule,
    ProjectsModule,
    ToolModule,
  ],
  providers: [
    { provide: APP_PIPE, useValue: new StandardSchemaValidationPipe() },
    { provide: APP_INTERCEPTOR, useClass: StandardSchemaSerializerInterceptor },
  ],
})
export class AppModule {}
