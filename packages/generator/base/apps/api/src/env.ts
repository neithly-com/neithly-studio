import { Global, Module } from "@nestjs/common";
// piece:database
import { dbEnv } from "@repo/db";
// end piece:database
import { nodeEnv, type RuntimeEnv } from "@repo/env";
import { loggerEnv } from "@repo/logger";
// piece:engine
import { queueEnv } from "@repo/queue";
// end piece:engine
import { createEnv } from "@t3-oss/env-core";
import { z } from "zod";

// piece:database
/**
 * What opens in development only: closed too while NODE_ENV is unset, which `nodeEnv` reads as
 * development. An app hosted without it would let its admin key write the data and call its routes as
 * anyone. `pnpm dev` says development (`development.env`), the Dockerfile production.
 */
function openInDevelopment(runtimeEnv: RuntimeEnv) {
  const setting = z.enum(["on", "off"]);
  return runtimeEnv.NODE_ENV ? setting.optional() : setting.default("off");
}
// end piece:database

export function apiEnv(runtimeEnv: RuntimeEnv = process.env) {
  return createEnv({
    extends: [
      nodeEnv(runtimeEnv),
      loggerEnv(runtimeEnv),
      // piece:database
      dbEnv(runtimeEnv),
      // end piece:database
      // piece:engine
      queueEnv(runtimeEnv),
      // end piece:engine
    ],
    server: {
      PORT: z.coerce.number().int().default(3000),
      // The key of the admin API (/admin/v1). None: the admin API is closed. Visible ASCII with
      // no space, as the platform takes it: pnpm bootstrap writes one in hex.
      ADMIN_API_KEY: z
        .string()
        .regex(/^[\x21-\x7E]{32,512}$/, "32 to 512 visible ASCII characters, no space")
        .optional(),
      // The secret the applications of an environment share, to call each other: sent in
      // x-apps-secret, checked by the routes marked `@ForApps()`. None: those
      // routes refuse every call. The addresses of the others are in APP_URL_<ID>.
      APPS_SECRET: z
        .string()
        .regex(/^[\x21-\x7E]{32,512}$/, "32 to 512 visible ASCII characters, no space")
        .optional(),
      // The key of the application's own routes marked `access: key`: sent by their callers in
      // x-api-key. None: those routes refuse every call. Not the admin key, which only the tool uses.
      API_KEY: z
        .string()
        .regex(/^[\x21-\x7E]{32,512}$/, "32 to 512 visible ASCII characters, no space")
        .optional(),
      // piece:database
      // Whether the admin API writes the rows of the tables (/admin/v1/tables): `on` or `off`.
      // Unset, it does in development only: in production, the key would write the data.
      ADMIN_DATA_WRITES: openInDevelopment(runtimeEnv),
      // Whether the admin API runs the simulation of an extension (/admin/v1/simulate): `on` or
      // `off`. Unset, it does in development only: it counts rows by the rules of the extension.
      ADMIN_SIMULATION: openInDevelopment(runtimeEnv),
      // end piece:database
      // piece:engine
      // Whether the admin API opens the test mode (/admin/v1/test): `on` or `off`. Unset, it does
      // in development only: in production, the key would reset the database.
      ADMIN_TEST_MODE: openInDevelopment(runtimeEnv),
      // How many days a finished run is kept, with its steps and the events: what they received and
      // gave may hold personal data. 0: for ever.
      RUN_RETENTION_DAYS: z.coerce.number().int().min(0).max(36_500).default(90),
      // end piece:engine
      // Whether /swagger, /swagger-json and /swagger-yaml answer anyone: `on` or `off`. Unset, they do in
      // development only: in production they show every route of the API, and answer the admin key
      // alone (the platform reads the routes of an environment there).
      API_DOCS: z.enum(["on", "off"]).optional(),
      // The commit of the code that runs, that the admin API says: given to the build of the image,
      // or by whoever starts the app. Unset: read with git in development, unknown in production.
      APP_COMMIT: z
        .string()
        .regex(/^[0-9a-f]{7,64}$/, "a commit in hexadecimal, as git writes it")
        .optional(),
    },
    runtimeEnv,
    emptyStringAsUndefined: true,
  });
}

export type ApiEnv = ReturnType<typeof apiEnv>;

/**
 * Whether the test mode is open, its routes and the breakpoints of the engine: as ADMIN_TEST_MODE
 * says, or in development only. The Dev of the platform, built and run in production, opens it.
 */
// piece:engine
export function testModeOpen(env: Pick<ApiEnv, "ADMIN_TEST_MODE" | "NODE_ENV">) {
  return env.ADMIN_TEST_MODE === undefined
    ? env.NODE_ENV !== "production"
    : env.ADMIN_TEST_MODE === "on";
}
// end piece:engine

// piece:database
/** Whether the simulation of an extension is open: as ADMIN_SIMULATION says, or in development only. */
export function simulationOpen(env: Pick<ApiEnv, "ADMIN_SIMULATION" | "NODE_ENV">) {
  return env.ADMIN_SIMULATION === undefined
    ? env.NODE_ENV !== "production"
    : env.ADMIN_SIMULATION === "on";
}
// end piece:database

/** Whether the documentation of the API answers anyone: as API_DOCS says, or in development only. */
export function docsOpen(env: Pick<ApiEnv, "API_DOCS" | "NODE_ENV">) {
  return env.API_DOCS === undefined ? env.NODE_ENV !== "production" : env.API_DOCS === "on";
}

export const ENV = Symbol("ENV");

@Global()
@Module({
  providers: [{ provide: ENV, useFactory: () => apiEnv() }],
  exports: [ENV],
})
export class EnvModule {}
