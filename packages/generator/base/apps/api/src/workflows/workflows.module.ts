import { AsyncLocalStorage } from "node:async_hooks";

import {
  type ArgumentsHost,
  type BeforeApplicationShutdown,
  Catch,
  type DynamicModule,
  Global,
  HttpException,
  Inject,
  InternalServerErrorException,
  Injectable,
  Logger,
  Module,
  StandardSchemaValidationPipe,
  type Type,
} from "@nestjs/common";
import {
  APP_FILTER,
  APP_INTERCEPTOR,
  BaseExceptionFilter,
  DiscoveryModule,
  DiscoveryService,
  ModulesContainer,
} from "@nestjs/core";
import { trace } from "@opentelemetry/api";
import type { Db } from "@repo/db";
import {
  createEngine,
  defineWorkflow,
  type Engine,
  type EventDefinition,
  stepAwareDb,
  StepLimitReached,
  TestTools,
  WorkflowError,
  type WorkflowDefinition,
} from "@repo/workflow";
import type { Redis } from "ioredis";

import { DB } from "#src/database";
import { type ApiEnv, ENV, testModeOpen } from "#src/env";
import { IDENTITY } from "#src/identity";
import { VALKEY } from "#src/valkey";
import { IdempotencyInterceptor, requestKey } from "#src/workflows/idempotency-header";
import { markStarted, StartedWorkflowInterceptor } from "#src/workflows/stopped-calls";
import {
  type DescribedWorkflow,
  EventsMetadata,
  type WorkflowOptions,
  WorkflowMetadata,
} from "#src/workflows/workflow.decorator";

export const ENGINE = Symbol("ENGINE");
export const WORKFLOW_CATALOG = Symbol("WORKFLOW_CATALOG");
/** The root module of the app, as the generator and the console write it: its workflows are filed in none. */
const ROOT_MODULE = "AppModule";
/**
 * The database as the steps of a workflow see it: in a transactional step, the transaction of the
 * step, with its emissions; anywhere else, the database itself.
 */
export const WORKFLOW_DB = Symbol("WORKFLOW_DB");

/** The workflows and the events of the modules the app imports. */
export interface WorkflowCatalog {
  /** By class: what `Workflows.run` looks up. */
  definitions: Map<Function, WorkflowDefinition>;
  /** The instance each definition runs, by the same class: there once the app started. */
  instances: Map<Function, () => CallableWorkflow>;
  /** What each definition does seen from outside: what the admin API says of the app. */
  descriptions: Map<WorkflowDefinition, DescribedWorkflow>;
  events: EventDefinition[];
}

/**
 * The routes of the workflows of the modules, read from their decorators alone. A preview app
 * (`openapi.ts`) instantiates nothing and Nest's discovery finds no workflow there, but the classes
 * are in the modules container, and the metadata is on them.
 */
export function routesOfModules(modules: ModulesContainer) {
  const routes: (WorkflowOptions["route"] | undefined)[] = [];
  for (const module of modules.values()) {
    for (const { metatype } of module.providers.values()) {
      if (typeof metatype !== "function") continue;
      const options = Reflect.getMetadata(WorkflowMetadata.KEY, metatype) as
        | WorkflowOptions
        | undefined;
      if (options) routes.push(options.route);
    }
  }
  return routes;
}

function catalogOf(discovery: DiscoveryService): WorkflowCatalog {
  const definitions = new Map<Function, WorkflowDefinition>();
  const instances = new Map<Function, () => CallableWorkflow>();
  const descriptions = new Map<WorkflowDefinition, DescribedWorkflow>();
  for (const wrapper of discovery.getProviders({ metadataKey: WorkflowMetadata.KEY })) {
    const options = discovery.getMetadataByDecorator(WorkflowMetadata, wrapper);
    if (options && wrapper.metatype) {
      // The engine gets the workflow alone: its trigger and its code. What it does seen from
      // outside, its documentation included, is for the admin API.
      const { route, emits, waits, description, ...workflow } = options;
      // The module that declares it, by its class: none in the root module of the app.
      const host = wrapper.host?.metatype?.name;
      const filedIn = host === undefined || host === ROOT_MODULE ? undefined : host;
      const definition = defineWorkflow({
        ...workflow,
        // The instance Nest made, with what it injected: there when a run starts.
        // The code of the class: its steps are methods, the engine is imported.
        run: (_ctx, input) => {
          const workflow = wrapper.instance as { run(input: unknown): Promise<unknown> };
          // Only a route gives a caller, through `Workflows.run`. An event, a schedule or `launch`
          // has none, and no type says so: refused before the first step, not halfway.
          if (workflow.run.length > 1) throw new WorkflowError(401, NO_CALLER);
          return workflow.run(input);
        },
      });
      definitions.set(wrapper.metatype, definition);
      instances.set(wrapper.metatype, () => wrapper.instance as CallableWorkflow);
      descriptions.set(definition, { route, emits, waits, description, module: filedIn });
    }
  }
  const events = new Map<string, EventDefinition>();
  for (const wrapper of discovery.getProviders({ metadataKey: EventsMetadata.KEY })) {
    for (const event of discovery.getMetadataByDecorator(EventsMetadata, wrapper) ?? []) {
      events.set(event.name, event);
    }
  }
  return { definitions, instances, descriptions, events: [...events.values()] };
}

/** A workflow that asks who calls, started by something no one is signed in to. */
const NO_CALLER = "This workflow needs a signed-in user: only a route can start it";

/** What the routes check their own part of a request with: the same refusal, in the same words. */
const WHOLE_INPUT = new StandardSchemaValidationPipe({ transform: false });

/** The `run` of any workflow, with or without a caller beside its input. */
type CallableRun = (input: never, caller: never) => Promise<unknown>;
type CallableWorkflow = { run(input: unknown, caller: unknown): Promise<unknown> };

/**
 * What a route gives after the input: the caller a workflow asks for. A route may give one to a
 * workflow that takes none yet: the editor writes it as soon as the route asks for a signed-in user.
 */
type CallerOf<Run extends CallableRun> =
  Parameters<Run> extends [unknown, infer Caller] ? [caller: Caller] : [caller?: unknown];

/** Runs a workflow of the app in the request: what it returns, or the refusal it throws. */
@Injectable()
export class Workflows {
  constructor(
    @Inject(ENGINE) private readonly engine: Engine,
    @Inject(WORKFLOW_CATALOG) private readonly catalog: WorkflowCatalog,
  ) {}

  /**
   * `caller`: the signed-in user of the route (`@Caller()`), asked for by the types when the `run`
   * of the workflow takes one beside its input.
   */
  async run<Run extends CallableRun>(
    workflow: Type<{ run: Run }>,
    input: unknown,
    ...[caller]: CallerOf<Run>
  ): Promise<Awaited<ReturnType<Run>>> {
    type Output = Awaited<ReturnType<Run>>;
    const definition = this.catalog.definitions.get(workflow);
    const instance = this.catalog.instances.get(workflow);
    if (!definition || !instance) {
      throw new Error(`${workflow.name} is not a provider of a module of this app`);
    }
    // A route whose path gives a part of the input checks it in two pieces, and a rule on the
    // whole (« Contrainte sur l'ensemble ») in none: broken, it is a 400 here, not a 500 of the
    // engine, which parses the input itself.
    await WHOLE_INPUT.transform(input, { type: "body", schema: definition.input });
    // The key of the request, when it brings one: a repeat gets the first answer.
    // The caller goes with this call alone: the definition the engine keeps has none.
    const called: WorkflowDefinition =
      caller === undefined
        ? definition
        : {
            ...definition,
            run: (_ctx, parsed) => withCaller(caller, () => instance().run(parsed, caller)),
          };
    const key = requestKey();
    const started = markStarted();
    return this.engine.runSync(called as WorkflowDefinition<Output>, input, {
      ...key,
      onRun: started,
      // A repeat answered from its key runs nothing: the first call was counted, this one is not.
      ...(key && {
        onReplay: () => {
          key.onReplay();
          started();
        },
      }),
    });
  }
}

/**
 * The person of the route that started the run, kept for the extensions' nodes the steps call
 * (ADR 0092: « Give a role » acts as the person signed in, never as an input). Read-only for them,
 * under a symbol of the process so that a project with no extension needs none of their code. It
 * goes with this call alone, as the caller does: a run that is resumed later, or started by an event,
 * a schedule or `launch`, has none, and what asks for one refuses.
 */
const CALLER = Symbol.for("nocode.workflow-caller");

function withCaller<Result>(caller: unknown, run: () => Result): Result {
  const { id, role } = (caller ?? {}) as { id?: unknown; role?: unknown };
  if (typeof id !== "string") return run();
  const holder = globalThis as {
    [CALLER]?: AsyncLocalStorage<{ id: string; role: string | null }>;
  };
  const storage = (holder[CALLER] ??= new AsyncLocalStorage());
  return storage.run({ id, role: typeof role === "string" ? role : null }, run);
}

/** A workflow that refuses answers with its status, like an HttpException. */
@Catch(WorkflowError)
class WorkflowErrorFilter extends BaseExceptionFilter {
  override catch(error: WorkflowError, host: ArgumentsHost) {
    super.catch(new HttpException(error.message, error.status), host);
  }
}

/**
 * A request whose workflow went past its step limit: a loop that may never end. The caller is told
 * why in a sentence instead of a bare "Internal server error" (test of 2026-12-23, H18); the
 * limit and the `maxSteps` hint stay in the log and in development, as they say how the workflow
 * is built.
 */
@Catch(StepLimitReached)
class StepLimitFilter extends BaseExceptionFilter {
  private readonly logger = new Logger("Workflows");

  constructor(@Inject(ENV) private readonly env: ApiEnv) {
    super();
  }

  override catch(error: StepLimitReached, host: ArgumentsHost) {
    this.logger.error(error.message);
    const message =
      this.env.NODE_ENV === "production"
        ? "The request was stopped: its workflow took too many steps."
        : error.message;
    super.catch(new InternalServerErrorException(message), host);
  }
}

/** Holds the events a module declares: the engine finds them by their metadata. */
@Module({})
class WorkflowEventsModule {}

/** The roles of the engine are started by main.ts, once the migrations have run. */
@Global()
@Module({
  imports: [DiscoveryModule],
  providers: [
    { provide: WORKFLOW_CATALOG, inject: [DiscoveryService], useFactory: catalogOf },
    {
      provide: ENGINE,
      inject: [DB, VALKEY, WORKFLOW_CATALOG, ENV],
      useFactory: (db: Db, connection: Redis, catalog: WorkflowCatalog, env: ApiEnv) => {
        const workflows = [...catalog.definitions.values()];
        const durable = new Set(
          workflows
            .filter((workflow) => workflow.trigger.type !== "http")
            .map((workflow) => workflow.slug),
        );
        return createEngine({
          db,
          connection,
          // Its runs wake through a queue of its own: the other apps run theirs.
          app: IDENTITY.id,
          // A workflow run in a request is not the engine's: it only runs the durable ones. Except
          // the request version of a workflow that was durable: synced, it becomes the current
          // version, so the old one, kept for its runs under way, gets no new run from its trigger.
          workflows: workflows.filter(
            (workflow) => workflow.trigger.type !== "http" || durable.has(workflow.slug),
          ),
          events: catalog.events,
          logger: new Logger("Workflows"),
          retentionDays: env.RUN_RETENTION_DAYS,
          // What leads from a refused or failed call to its lines of the log.
          traceId: () => trace.getActiveSpan()?.spanContext().traceId,
          // The breakpoints of the test mode: in development, or where ADMIN_TEST_MODE opens it.
          ...(testModeOpen(env) && { testTools: new TestTools() }),
        });
      },
    },
    Workflows,
    { provide: WORKFLOW_DB, inject: [DB], useFactory: (db: Db) => stepAwareDb(db) },
    { provide: APP_FILTER, useClass: WorkflowErrorFilter },
    { provide: APP_FILTER, useClass: StepLimitFilter },
    // The key of a request that may be repeated, for the workflows it runs.
    { provide: APP_INTERCEPTOR, useClass: IdempotencyInterceptor },
    // Which requests reached their workflow: the others are counted by `countStoppedCalls`.
    { provide: APP_INTERCEPTOR, useClass: StartedWorkflowInterceptor },
  ],
  exports: [ENGINE, WORKFLOW_CATALOG, WORKFLOW_DB, Workflows],
})
export class WorkflowsModule implements BeforeApplicationShutdown {
  constructor(@Inject(ENGINE) private readonly engine: Engine) {}

  /**
   * The events a module declares to the engine, those that start its workflows included:
   * `imports: [WorkflowsModule.forFeature({ events })]`.
   */
  static forFeature({ events }: { events: readonly EventDefinition[] }): DynamicModule {
    @EventsMetadata(events)
    class ModuleEvents {}
    return { module: WorkflowEventsModule, providers: [ModuleEvents] };
  }

  /** Before the connections close, in onApplicationShutdown: the runs under way end first. */
  async beforeApplicationShutdown() {
    await this.engine.stop();
  }
}
