// piece:database
import { join } from "node:path";

// end piece:database
// piece:database
import { Logger } from "@nestjs/common";
// end piece:database
import { NestFactory } from "@nestjs/core";
import { SwaggerModule } from "@nestjs/swagger";
// piece:database
import { type Db, migrateExclusively } from "@repo/db";
// end piece:database
// piece:engine
import type { Engine } from "@repo/workflow";
// end piece:engine

import { AppModule } from "#src/app.module";
import { APP_OPTIONS, configureApp, createOpenApiDocument } from "#src/app.setup";
// piece:database
import { DB } from "#src/database";
// end piece:database
import { type ApiEnv, ENV } from "#src/env";
// piece:engine
import { ENGINE } from "#src/workflows/workflows.module";
// end piece:engine

const app = configureApp(await NestFactory.create(AppModule, APP_OPTIONS));
app.enableShutdownHooks();

// piece:database
const logger = new Logger("Startup");
/** Runs a step of the startup; its failure stops the API, with what to check in the log. */
async function step(check: string, run: () => Promise<unknown>) {
  try {
    await run();
  } catch (error) {
    logger.fatal({ err: error }, `The API cannot start: check ${check}`);
    process.exit(1);
  }
}
// end piece:database

// piece:database
// The build copies the migrations of @repo/db next to the bundle.
await step("that Postgres is up and DATABASE_URL", () =>
  migrateExclusively(app.get<Db>(DB), {
    migrationsFolder: join(import.meta.dirname, "migrations"),
  }),
);
// end piece:database

// piece:engine
await step("that Postgres is up", async () => {
  const engine = app.get<Engine>(ENGINE);
  await engine.sync();
  await engine.start();
});
// end piece:engine

SwaggerModule.setup("docs", app, createOpenApiDocument(app));
await app.listen(app.get<ApiEnv>(ENV).PORT);
