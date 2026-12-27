import {
  // piece:engine
  type BeforeApplicationShutdown,
  // end piece:engine
  Inject,
  // piece:database|engine
  Logger,
  // end piece:database|engine
  Module,
  // piece:engine
  type OnApplicationBootstrap,
  // end piece:engine
  type OnApplicationShutdown,
  type OnModuleInit,
} from "@nestjs/common";
// piece:database
import * as schema from "@repo/db";
import { createDb, type Db } from "@repo/db";
// end piece:database
// piece:engine
import { createInstanceBeat } from "@repo/workflow";
import { createAdmin } from "@repo/workflow/admin";
// end piece:engine

// piece:engine
import { AdminActionsController } from "#src/admin/actions.controller";
// end piece:engine
import { ADMIN, AdminController } from "#src/admin/admin.controller";
import { AdminKeyGuard } from "#src/admin/admin.guard";
// piece:engine
import { describeApp } from "#src/admin/app-description";
// end piece:engine
// piece:database
import { createData, tablesOf } from "#src/admin/data/data";
import { AdminDataController, DATA } from "#src/admin/data/data.controller";
// end piece:database
// piece:users
import { AdminPeopleController } from "#src/admin/data/people.controller";
import { AdminPersonExtensionsController } from "#src/admin/data/person-extensions.controller";
// end piece:users
// piece:!engine
import { createLeanAdmin } from "#src/admin/process/lean-admin";
// end piece:!engine
import { branchOf, commitOf } from "#src/admin/process/local";
import { LOG_TAIL } from "#src/admin/process/log-tail";
import { METRICS, type Metrics } from "#src/admin/process/metrics";
import {
  AdminProcessController,
  PROCESS_LOGS,
  PROCESS_METRICS,
} from "#src/admin/process/process.controller";
// piece:database
import { SimulationModule } from "#src/admin/simulation/simulation.module";
// end piece:database
// piece:engine
import { AdminTestController, TestModeGuard } from "#src/admin/test-mode/test.controller";
import { DB } from "#src/database";
// end piece:engine
import {
  type ApiEnv,
  ENV,
  // piece:engine
  testModeOpen,
  // end piece:engine
} from "#src/env";
import { IDENTITY } from "#src/identity";
// piece:engine
import { INSTANCE } from "#src/instance";
import { WORKFLOW_CATALOG, type WorkflowCatalog } from "#src/workflows/workflows.module";
// end piece:engine

// piece:database
export const ADMIN_DB = Symbol("ADMIN_DB");
// end piece:database
/** The commit of the code that runs, read once at the start: none when unknown. */
export const RUNNING_COMMIT = Symbol("RUNNING_COMMIT");
// piece:engine
/** The sign of life of this process in wf.instances, every 10 s (revision 12). */
export const INSTANCE_BEAT = Symbol("INSTANCE_BEAT");
// end piece:engine
// piece:database
/** The pool that writes the rows of the tables, or none where writing them is closed. */
export const ADMIN_WRITE_DB = Symbol("ADMIN_WRITE_DB");
// end piece:database

// piece:database
/**
 * The reads of the admin API go through a pool of their own: few connections, read only, and a
 * statement stopped after 4 s. A dashboard that asks a lot never takes the connections of the
 * engine, and a query a client gave up on stops in Postgres too.
 */
export const ADMIN_POOL = { max: 3, statementTimeoutMs: 4000, readOnly: true } as const;

/** The writes of the rows of the tables: a pool of their own, as small, stopped after 4 s too. */
export const ADMIN_WRITE_POOL = { max: 2, statementTimeoutMs: 4000 } as const;

/**
 * Whether the admin API writes the rows of the tables: as ADMIN_DATA_WRITES says, or in development
 * only. Where it does, its key writes the data.
 */
export function dataWritesOpen(env: Pick<ApiEnv, "ADMIN_DATA_WRITES" | "NODE_ENV">) {
  return env.ADMIN_DATA_WRITES === undefined
    ? env.NODE_ENV !== "production"
    : env.ADMIN_DATA_WRITES === "on";
}
// end piece:database

// piece:users
/**
 * Spread into the options, never written there: a project made before revision 26 that takes this
 * file with the signed-in users has an admin API whose options do not know `people`. It then goes
 * unsaid, until the code of the tool is updated, where the literal would not type check.
 */
const PEOPLE = { people: true } as const;
// end piece:users

/** The admin API of the project: `/admin/v1`, behind ADMIN_API_KEY. */
@Module({
  imports: [
    // piece:database
    SimulationModule,
    // end piece:database
  ],
  controllers: [
    AdminController,
    // piece:engine
    AdminTestController,
    // end piece:engine
    // piece:database
    AdminDataController,
    // end piece:database
    // piece:users
    AdminPeopleController,
    AdminPersonExtensionsController,
    // end piece:users
    AdminProcessController,
    // piece:engine
    AdminActionsController,
    // end piece:engine
  ],
  providers: [
    // piece:database
    {
      provide: ADMIN_DB,
      inject: [ENV],
      useFactory: (env: ApiEnv) =>
        createDb(env.DATABASE_URL, new Logger("Postgres (admin)"), ADMIN_POOL),
    },
    // end piece:database
    {
      provide: RUNNING_COMMIT,
      inject: [ENV],
      // As APP_COMMIT says it, set by whoever built or started the app; in development, the one
      // checked out.
      useFactory: async (env: ApiEnv) =>
        env.APP_COMMIT ?? (env.NODE_ENV === "production" ? null : await commitOf(process.cwd())),
    },
    // piece:engine
    {
      provide: INSTANCE_BEAT,
      inject: [DB, WORKFLOW_CATALOG, RUNNING_COMMIT],
      // Through the pool of the app: the pool of the admin API only reads.
      useFactory: (db: Db, catalog: WorkflowCatalog, commit: string | null) =>
        createInstanceBeat({
          db,
          instance: {
            id: INSTANCE.id,
            app: IDENTITY.id,
            commit,
            description: describeApp(IDENTITY, catalog),
          },
          logger: new Logger("Instances"),
        }),
    },
    {
      provide: ADMIN,
      inject: [ADMIN_DB, ENV, RUNNING_COMMIT],
      // In development, the branch the developer checked out: the console says what Local runs.
      // The test mode is open there, and where ADMIN_TEST_MODE opens it.
      useFactory: async (db: Db, env: ApiEnv, commit: string | null) =>
        createAdmin(db, {
          app: { id: IDENTITY.id },
          branch: env.NODE_ENV === "production" ? null : await branchOf(process.cwd()),
          commit,
          test: testModeOpen(env),
          instance: INSTANCE,
          // piece:users
          ...PEOPLE,
          // end piece:users
        }),
    },
    // end piece:engine
    // piece:!engine
    {
      provide: ADMIN,
      inject: [ENV, RUNNING_COMMIT],
      useFactory: async (env: ApiEnv, commit: string | null) =>
        createLeanAdmin({
          app: { id: IDENTITY.id },
          branch: env.NODE_ENV === "production" ? null : await branchOf(process.cwd()),
          commit,
          // piece:database
          tables: true,
          // end piece:database
          // piece:!database
          tables: false,
          // end piece:!database
          // piece:users
          ...PEOPLE,
          // end piece:users
        }),
    },
    // end piece:!engine
    // piece:database
    {
      provide: ADMIN_WRITE_DB,
      inject: [ENV],
      useFactory: (env: ApiEnv) =>
        dataWritesOpen(env)
          ? createDb(env.DATABASE_URL, new Logger("Postgres (admin, writes)"), ADMIN_WRITE_POOL)
          : null,
    },
    {
      provide: DATA,
      inject: [ADMIN_DB, ADMIN_WRITE_DB],
      // The tables of the code: those `@repo/db` exports.
      useFactory: (read: Db, write: Db | null) =>
        createData(tablesOf(schema as Record<string, unknown>), { read, write }),
    },
    // end piece:database
    // What the process measures of itself and the lines it wrote, from its start (revision 9).
    { provide: PROCESS_METRICS, useValue: METRICS },
    { provide: PROCESS_LOGS, useValue: LOG_TAIL },
    AdminKeyGuard,
    // piece:engine
    TestModeGuard,
    // end piece:engine
  ],
})
export class AdminModule
  implements
    OnModuleInit,
    // piece:engine
    OnApplicationBootstrap,
    BeforeApplicationShutdown,
    // end piece:engine
    OnApplicationShutdown
{
  constructor(
    // piece:engine
    @Inject(INSTANCE_BEAT) private readonly beat: ReturnType<typeof createInstanceBeat>,
    // end piece:engine
    // piece:database
    @Inject(ADMIN_DB) private readonly db: Db,
    @Inject(ADMIN_WRITE_DB) private readonly writeDb: Db | null,
    // end piece:database
    @Inject(PROCESS_METRICS) private readonly metrics: Metrics,
  ) {}

  /** The process sampled each minute; its requests are counted by configureApp. */
  onModuleInit() {
    this.metrics.start();
  }

  // piece:engine
  /**
   * Once the app is up, the migrations run: the process says it is alive in wf.instances, so
   * that any API of the project says it runs, with its commit and its versions.
   */
  onApplicationBootstrap() {
    this.beat.start();
  }

  /** Its row goes before the connections close: its app no longer runs if it was the last. */
  async beforeApplicationShutdown() {
    await this.beat.stop();
  }

  // end piece:engine
  // piece:database
  async onApplicationShutdown() {
    this.metrics.stop();
    await Promise.all([this.db.$client.end(), this.writeDb?.$client.end()]);
  }
  // end piece:database
  // piece:!database
  onApplicationShutdown() {
    this.metrics.stop();
  }
  // end piece:!database
}
