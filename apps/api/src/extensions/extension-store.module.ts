import { resolve } from "node:path";

import { Global, Logger, Module } from "@nestjs/common";
import { ExtensionStore } from "@repo/app-kinds/store";

import { type ApiEnv, ENV } from "#src/env";
import { SHIPPED_EXTENSIONS } from "#src/extensions/extensions";

/**
 * The extensions of the instance (ADR 0032): those the tool ships with and those imported, read
 * again as one is installed or removed. Global: the projects read their kinds through it.
 */
@Global()
@Module({
  providers: [
    {
      provide: ExtensionStore,
      inject: [ENV],
      useFactory: (env: ApiEnv) => {
        const logger = new Logger("Extensions");
        return new ExtensionStore(
          { shipped: SHIPPED_EXTENSIONS, installed: resolve(env.EXTENSIONS_DIR) },
          (message) => logger.warn(message),
        );
      },
    },
  ],
  exports: [ExtensionStore],
})
export class ExtensionStoreModule {}
