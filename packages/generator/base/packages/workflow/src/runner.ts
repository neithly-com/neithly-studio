import { AsyncLocalStorage } from "node:async_hooks";

import { CallsInFlight } from "./calls-in-flight";
import { decode, encode, encodedSize, type Json, storableText } from "./codec";
import { isConflict, replayingConflicts } from "./conflicts";
import type {
  Duration,
  RollbackOptions,
  StepInfo,
  StepOptions,
  TryBlock,
  WaitOptions,
  WorkflowContext,
  WorkflowDb,
} from "./context";
import { currentStep, type EngineContext, inPlace } from "./current";
import { MAX_DURATION_MS, toMilliseconds } from "./duration";
import type { ExecutionOutcome, EngineLogger } from "./engine";
import {
  isFinal,
  leftRunning,
  notInTransaction,
  swallowedStatement,
  WorkflowError,
} from "./errors";
import { type FaultPoint, type Faults, SimulatedCrash } from "./faults";
import { EventChainTooLong, MAX_EVENT_CHAIN, MAX_STEPS_OF_RUN, StepLimitReached } from "./limits";
import type { Registry } from "./registry";
import {
  type ClaimedRun,
  type HeldStepWrite,
  LeaseLost,
  type StepRow,
  type StepWrite,
  type Store,
} from "./store";
import type { TestTools } from "./test-tools";
import { turnOf, type Turn } from "./turns";
import type { WakeUp } from "./wake";

/** Stops a replay at a sleep or a wait: nothing stays in memory, a wake-up starts over. */
class Suspend extends Error {}

/** Stops a replay before a step, its run paused or cancelled from the admin API. */
class Stopped extends Error {}

/** The database or a write failed: the run is left as a dead worker leaves it, not failed. */
class Interrupted extends Error {}

/** The cuts in a row a run is allowed: at the last, it fails rather than cut the app again. */
const MAX_CUTS = 3;

/**
 * What cut the app each time it was started: a loop without end, a process that runs out of memory.
 * Started again at each start, it would keep the app from ever answering (test of 2026-12-15, L8).
 */
class InterruptedError extends Error {
  override readonly name = "InterruptedError";

  constructor(what: "step" | "run", cuts: number) {
    super(
      what === "step"
        ? `The step was interrupted ${cuts} times in a row before it ended: it was not started again`
        : `The run was interrupted ${cuts} times in a row, outside of its steps: it was not started again`,
    );
  }
}

/** What a replay of a step that failed for good throws, as the first execution did. */
export class StepFailedError extends Error {
  /** The code and the causes the step's error recorded, which the run's failure records again. */
  readonly recorded: { code?: Json; cause?: Json };

  constructor(error: unknown) {
    const { name, message, code, cause } = error as {
      name?: string;
      message?: string;
      code?: Json;
      cause?: Json;
    };
    super(message ?? "The step failed");
    this.name = name ?? "StepFailedError";
    this.recorded = {
      ...(code !== undefined && { code }),
      ...(cause !== undefined && { cause }),
    };
  }
}

/**
 * A halt ends the replay and says nothing of the workflow: never a step or run failure. It is
 * also kept on the Execution, as workflow code may catch it.
 */
function isHalt(error: unknown) {
  return (
    error instanceof Suspend ||
    error instanceof Stopped ||
    error instanceof LeaseLost ||
    error instanceof Interrupted ||
    // Not a failure its code may catch: a `catch` in its loop would go round without end.
    error instanceof StepLimitReached ||
    error instanceof SimulatedCrash
  );
}

/** What the workflow gets for a step that failed for good: a refusal stays one, as in a request. */
function stepFailure(stored: unknown): Error {
  const { status, message } = stored as { status?: number; message?: string };
  return status === undefined ? new StepFailedError(stored) : new WorkflowError(status, message);
}

/**
 * Refuses a match without a value somewhere. The codec leaves such a key out, as JSON does: the
 * match `{ orderId: undefined }` would become `{}`, which every payload contains, and the wait of
 * one order would be released by the emission of any other.
 */
function assertMatchDefined(value: unknown, path: string) {
  if (value === undefined || typeof value === "function" || typeof value === "symbol") {
    throw new Error(
      `The match of a wait has no value at ${path}: every value of a match must be defined`,
    );
  }
  // A date, as anything with a `toJSON`, is encoded as what that gives.
  if (
    value === null ||
    typeof value !== "object" ||
    typeof (value as { toJSON?: unknown }).toJSON === "function"
  ) {
    return;
  }
  for (const [key, item] of Object.entries(value)) {
    assertMatchDefined(item, Array.isArray(value) ? `${path}[${key}]` : `${path}.${key}`);
  }
}

function serializeError(error: unknown): Json {
  return error instanceof Error
    ? {
        name: storableText(error.name),
        message: storableText(error.message),
        stack: error.stack === undefined ? null : storableText(error.stack),
        ...(error instanceof WorkflowError && { status: error.status }),
        // A step's failure thrown again in a replay: what it recorded, as it recorded it.
        ...(error instanceof StepFailedError
          ? error.recorded
          : { ...codeOf(error), ...causeOf(error, 1) }),
      }
    : { name: "Error", message: storableText(String(error)) };
}

/** How many causes an error keeps: fetch, then undici, then the system say why, at most. */
const CAUSES = 5;

/** The code of an error, which Node and Postgres give: `ENOTFOUND`, `23503`. */
function codeOf(error: object): { code?: string } {
  const { code } = error as { code?: unknown };
  return typeof code === "string" || typeof code === "number"
    ? { code: storableText(String(code)) }
    : {};
}

/**
 * What caused an error (`new Error(…, { cause })`), cause after cause: the name, the code and the
 * message of each. « fetch failed » says nothing of an address that does not exist, its cause
 * does (test of 2026-12-13, J29). Not their stacks: the error's own says where it was thrown.
 */
function causeOf(error: object, depth: number): { cause?: Json } {
  const { cause } = error as { cause?: unknown };
  if (cause === undefined || cause === null || depth > CAUSES) return {};
  if (typeof cause !== "object") {
    // A text, as `{ cause: "…" }` gives one, or a number; a function or a symbol says nothing.
    const text =
      typeof cause === "string"
        ? cause
        : typeof cause === "number" || typeof cause === "boolean" || typeof cause === "bigint"
          ? String(cause)
          : "";
    return { cause: { message: storableText(text) } };
  }
  // An error, or what has its fields: undici and pg give errors, others give objects.
  const { name, message } = cause as { name?: unknown; message?: unknown };
  return {
    cause: {
      ...(typeof name === "string" && { name: storableText(name) }),
      ...codeOf(cause),
      message: storableText(typeof message === "string" ? message : ""),
      ...placeOf(cause),
      ...causeOf(cause, depth + 1),
    },
  };
}

/** What pg gives of a statement Postgres refused, beside its code: which row, which rule. */
const PLACE = ["detail", "constraint", "table", "column"] as const;

/**
 * Where a refusal of Postgres is: « Key (number)=(F-1) already exists. », the constraint, its
 * table and column (test of 2026-12-13, J37). Not the other fields of pg (severity, position,
 * routine): they say nothing to whoever wrote the workflow.
 */
function placeOf(error: object) {
  const place: Record<string, string> = {};
  for (const key of PLACE) {
    const value = (error as Record<string, unknown>)[key];
    if (typeof value === "string") place[key] = storableText(value);
  }
  return place;
}

export interface RunnerDeps {
  store: Store;
  registry: Registry;
  faults: Faults | undefined;
  logger: EngineLogger;
  wake: (wakeUps: WakeUp[]) => Promise<unknown>;
  heartbeatMs: number;
  maxOutputBytes: number;
  /** The breakpoints of the test mode, in development only. */
  testTools?: TestTools | undefined;
}

/** What one execution of a run shares between its contexts. */
interface Execution {
  deps: RunnerDeps;
  run: ClaimedRun;
  /** The workflow of the run, which the breakpoints name. */
  slug: string;
  steps: Map<string, StepRow>;
  /** The keys this execution went through: unlike `steps`, it starts empty on a replay. */
  seen: Set<string>;
  /** The undos of the steps done so far, the latest last. A replay builds the list again. */
  undos: PendingUndo[];
  /** The `ctx.try` blocks the replay is in, the innermost last. */
  blocks: Block[];
  /** Once set, the replay is over: whatever the workflow caught, nothing more gets written. */
  halt?: Error;
  /** A misuse of the engine: thrown again at each call, and the run fails on it, caught or not. */
  fatal?: Error;
  /** The key of the step whose function runs: no other may start meanwhile. */
  stepping?: string | undefined;
  /** The transaction block that is open: nothing written outside of it may start meanwhile. */
  transaction?: TransactionBlock | undefined;
  /** Its steps, and its emissions and launches outside of them, against `maxSteps`. */
  done: number;
  maxSteps: number;
  /** The events that led to the run, read at its first emission. */
  chain?: string[];
  maxEventChain: number;
  /** Tells the runner the replay is over, while the code of the workflow waits forever. */
  stop: () => void;
}

export interface PendingUndo {
  key: string;
  run: (ctx: WorkflowContext) => Promise<unknown>;
}

export interface Block {
  /** Where the undos of this block start, in `Execution.undos`. */
  undosFrom: number;
  /** Whether it is in its `catch`, the only place for a rollback. */
  catching: boolean;
}

/** What is known while the function of a step runs. */
interface RunningStep {
  key: string;
  /** The transaction of its checkpoint, for a transactional step. */
  tx?: WorkflowDb;
  /** What numbers its emissions. A transactional step has none: they roll back with it. */
  emissions?: Map<string, number>;
}

/** A transaction block the code of the workflow is in. */
interface TransactionBlock {
  key: string;
  /** Its transaction; none in the replay of a block that committed, which writes nothing. */
  tx?: WorkflowDb;
  /** Its steps and its emissions that have not ended. */
  calls: CallsInFlight;
  /** Ends the block on the step limit, while its code waits forever. */
  limit: PromiseWithResolvers<never>;
  /** The last of its steps that failed: `thrown` tells whether the block failed on it. */
  failedStep?: { key: string; write: StepWrite; thrown: Error };
}

type Failure = { failed: true; error: unknown };

type Settled<T> = { failed: false; value: T } | Failure;

const runningStep = new AsyncLocalStorage<RunningStep>();

/** The block the calling code was written in, which `Execution.transaction` is checked against. */
const enclosingBlock = new AsyncLocalStorage<TransactionBlock>();

/** Ends the replay on a failure of the engine, which says nothing of the workflow. */
function haltOn(execution: Execution, error: unknown): Error {
  const halt = isHalt(error)
    ? (error as Error)
    : new Interrupted("A write of the engine failed", { cause: error });
  execution.halt ??= halt;
  return halt;
}

async function engineCall<T>(execution: Execution, work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    throw haltOn(execution, error);
  }
}

class DurableContext implements EngineContext {
  private readonly execution: Execution;
  private readonly store: Store;
  private readonly runId: string;
  private readonly leaseOwner: string;
  private readonly prefix: string;
  /** How many times each event was emitted from this context: what numbers the emissions. */
  private readonly emissions = new Map<string, number>();
  private readonly scopes = new Map<string, DurableContext>();

  constructor(execution: Execution, prefix: string) {
    this.execution = execution;
    this.store = execution.deps.store;
    this.runId = execution.run.id;
    this.leaseOwner = execution.run.leaseOwner;
    this.prefix = prefix;
  }

  get db(): WorkflowDb {
    return runningStep.getStore()?.tx ?? enclosingBlock.getStore()?.tx ?? this.store.db;
  }

  /** The same context for the same path: it keeps counting the emissions. */
  scope(path: string): WorkflowContext {
    const existing = this.scopes.get(path);
    if (existing) {
      return existing;
    }
    const created = new DurableContext(this.execution, this.key(path));
    this.scopes.set(path, created);
    return created;
  }

  private key(id: string) {
    return this.prefix ? `${this.prefix}.${id}` : id;
  }

  private assertRunning() {
    if (this.execution.fatal) {
      throw this.execution.fatal;
    }
    if (this.execution.halt) {
      throw this.execution.halt;
    }
  }

  /** A misuse of the engine: the workflow may catch it, the run fails on it all the same. */
  private refuse(error: Error): never {
    this.execution.fatal ??= error;
    throw error;
  }

  private assertOutsideTransaction(method: string) {
    const block = enclosingBlock.getStore();
    if (block) {
      this.refuse(notInTransaction(`${method}()`, block.key));
    }
  }

  /**
   * Code started beside a block without being awaited would write in its transaction, and code a
   * block left running would write after its commit.
   */
  private assertInOpenBlock(what: string) {
    const open = this.execution.transaction;
    const written = enclosingBlock.getStore();
    if (open !== written) {
      const { key } = (open ?? written)!;
      this.refuse(
        new Error(
          open
            ? `${what} started while the transaction ${key} ran: await each step, one at a time`
            : `${what} started after the end of the transaction ${key} it is in: await each step`,
        ),
      );
    }
  }

  /** A call the block it is in must not end before. Those inside a step end with the step. */
  private inFlight<T>(call: () => Promise<T>): Promise<T> {
    const block = runningStep.getStore() ? undefined : enclosingBlock.getStore();
    return block ? block.calls.track(call()) : call();
  }

  /** `step`, `sleep` and `waitFor` belong to the workflow, not to the function of a step. */
  private assertOutsideStep(method: string) {
    if (runningStep.getStore()) {
      this.refuse(new Error(`ctx.${method} cannot be called inside a step`));
    }
  }

  /**
   * Where the code of the workflow calls the engine. A halt, a pause first of all,
   * never comes out as an error there: an ordinary `catch` would take it for a failure, and an
   * ordinary `finally` would run at each pause. The call waits forever instead, and the runner,
   * told, ends the replay; nothing refers to the waiting code any more. Inside the function of a
   * step, or in a transaction block, a halt stays a throw: the transaction must roll back.
   */
  private async boundary<T>(work: () => Promise<T>): Promise<T> {
    if (runningStep.getStore() || enclosingBlock.getStore()?.tx) {
      return work();
    }
    try {
      return await work();
    } catch (error) {
      if (isHalt(error)) {
        this.execution.halt ??= error as Error;
      }
      if (this.execution.halt) {
        this.execution.stop();
        return new Promise<never>(() => undefined);
      }
      throw error;
    }
  }

  /**
   * In a transaction block, where a halt is a throw, the step limit is not one the code may catch:
   * its loop would go round without ever letting the process do anything else. The block is
   * rejected from outside, and rolled back; the call never comes back.
   */
  private async limited<T>(call: () => Promise<T>): Promise<T> {
    try {
      return await call();
    } catch (error) {
      const block = enclosingBlock.getStore();
      if (error instanceof StepLimitReached && block && !runningStep.getStore()) {
        block.limit.reject(error);
        return new Promise<never>(() => undefined);
      }
      throw error;
    }
  }

  /**
   * The start of `step`, `sleep`, `waitFor` and `try`. A key met twice would silently give back the
   * result of the first: the journal cannot tell a repeated id from a replay, this execution can.
   */
  private enter(method: string, id: string): { key: string; known: StepRow | undefined } {
    this.assertRunning();
    this.assertOutsideStep(method);
    const key = this.key(id);
    const { seen, steps, stepping } = this.execution;
    if (stepping) {
      this.refuse(
        new Error(`${key} started while the step ${stepping} ran: await each step, one at a time`),
      );
    }
    if (seen.has(key)) {
      this.refuse(new Error(`The id ${key} is used twice in this run: use ctx.scope in a loop`));
    }
    this.assertInOpenBlock(key);
    this.count(key);
    seen.add(key);
    return { key, known: steps.get(key) };
  }

  /** Counts what a loop does, replayed or not; undoing is not counted, so that it can undo. */
  private count(key: string) {
    if (key.startsWith("undo:")) {
      return;
    }
    if (this.execution.done >= this.execution.maxSteps) {
      this.execution.halt = new StepLimitReached(this.execution.maxSteps);
      throw this.execution.halt;
    }
    this.execution.done += 1;
  }

  /** The workflows whose runs led to this one, read once: nothing changes them afterwards. */
  private async chain(db: WorkflowDb = this.store.db) {
    const { execution, store, runId } = this;
    return (execution.chain ??= await engineCall(execution, () =>
      store.eventChainOf(db, runId, execution.maxEventChain),
    ));
  }

  /** Refuses the emission that would start a run past the longest chain of events allowed. */
  private async assertChain(event: string, db: WorkflowDb = this.store.db) {
    const { execution, store } = this;
    const { maxEventChain } = execution;
    const chain = await this.chain(db);
    if (chain.length < maxEventChain) {
      return;
    }
    if (await engineCall(execution, () => store.startsRuns(db, event))) {
      throw new EventChainTooLong(`${event} was not emitted`, maxEventChain, chain);
    }
  }

  private fault(point: FaultPoint, stepKey: string) {
    return engineCall(this.execution, async () => {
      await this.execution.deps.faults?.at({ point, runId: this.runId, stepKey });
    });
  }

  /** A write of the run: in a transaction that first checks the lease. */
  private guarded<T>(work: (tx: WorkflowDb) => Promise<T>) {
    return engineCall(this.execution, () =>
      this.store.transaction(async (tx) => {
        await this.store.guard(tx, this.runId, this.leaseOwner);
        return work(tx);
      }),
    );
  }

  /**
   * Before a step begins: a run paused or cancelled from the admin API stops here, its step not
   * begun, and gives its lease back. What its step in flight did was recorded first.
   */
  private async beginStep<T>(work: (tx: WorkflowDb) => Promise<T>): Promise<T> {
    const begun = await engineCall(this.execution, () =>
      this.store.transaction(async (tx) => {
        const status = await this.store.guard(tx, this.runId, this.leaseOwner);
        if (status !== "running") {
          await this.store.release(tx, this.runId);
          return undefined;
        }
        return { value: await work(tx) };
      }),
    );
    if (!begun) {
      this.execution.halt = new Stopped();
      throw this.execution.halt;
    }
    return begun.value;
  }

  private throwSuspend(): never {
    this.execution.halt = new Suspend();
    throw this.execution.halt;
  }

  private checkedOutput(value: unknown): Json {
    const encoded = encode(value);
    const { maxOutputBytes } = this.execution.deps;
    const size = encodedSize(encoded);
    if (size > maxOutputBytes) {
      throw new Error(
        `The output of the step is ${size} bytes, over the limit of ${maxOutputBytes}`,
      );
    }
    return encoded;
  }

  /** What the journal shows of the input of a step. Only shown: it never makes the step fail. */
  private journalInput({ input }: { input?: () => unknown }): Json | undefined {
    if (!input) {
      return undefined;
    }
    try {
      const encoded = encode(input());
      const size = encodedSize(encoded);
      return size > this.execution.deps.maxOutputBytes ? { tooLarge: size } : encoded;
    } catch (error) {
      return { unavailable: error instanceof Error ? storableText(error.message) : "Unknown" };
    }
  }

  /** Runs the function of a step and checks its output. Only a halt is thrown from here. */
  private async callFunction(
    step: RunningStep,
    info: StepInfo,
    fn: (info: StepInfo) => Promise<unknown>,
  ): Promise<Settled<Json>> {
    try {
      const value = await runningStep.run(step, () =>
        currentStep.run({ info, ...(step.tx && { tx: step.tx }) }, () => fn(info)),
      );
      this.assertRunning();
      return { failed: false, value: this.checkedOutput(value) };
    } catch (error) {
      if (isHalt(error)) {
        throw error;
      }
      return { failed: true, error };
    }
  }

  /** Its function starts, or starts again: found `running`, the execution before was cut in it. */
  private writeStarted(tx: WorkflowDb, key: string, input: Json | undefined) {
    const known = this.execution.steps.get(key);
    return this.store.writeStep(tx, this.runId, key, {
      status: "running",
      input,
      ...(known?.status === "running" && { interruptions: known.interruptions + 1 }),
    });
  }

  /**
   * `beginStep` with the write of a step that starts, in one statement (see `writeStepHeld`). A
   * run that is not `running`, or whose lease is lost, writes nothing there: the long way then
   * finds which, and gives the lease back.
   */
  private async startStep(key: string, input: Json | undefined) {
    const known = this.execution.steps.get(key);
    const row = await engineCall(this.execution, () =>
      this.store.writeStepHeld(
        this.runId,
        this.leaseOwner,
        key,
        {
          status: "running",
          input,
          ...(known?.status === "running" && { interruptions: known.interruptions + 1 }),
        },
        { onlyRunning: true },
      ),
    );
    if (!row) {
      await this.beginStep((tx) => this.writeStarted(tx, key, input));
    }
  }

  /**
   * The checkpoint of a step whose function ran outside of any transaction, in one statement.
   * A run with cuts to forget needs a second write: it takes the transaction.
   */
  private async checkpoint(key: string, attempts: number, output: Json): Promise<StepRow> {
    if (this.execution.run.cuts > 0) {
      return this.guarded((tx) => this.writeCheckpoint(tx, key, attempts, output));
    }
    // What a transaction would have written and not yet committed: the same as not writing.
    await this.fault("before-commit", key);
    const row = await engineCall(this.execution, () =>
      this.store.writeStepHeld(this.runId, this.leaseOwner, key, {
        status: "completed",
        attempts,
        output,
        error: null,
      }),
    );
    if (!row) {
      // Not held: the guard says so, as it did before.
      return this.guarded((tx) => this.writeCheckpoint(tx, key, attempts, output));
    }
    return row;
  }

  /** A step that ended without an output of its function, in one statement when it can be. */
  private async recordEnded(key: string, write: HeldStepWrite): Promise<StepRow> {
    if (this.execution.run.cuts === 0) {
      const row = await engineCall(this.execution, () =>
        this.store.writeStepHeld(this.runId, this.leaseOwner, key, write),
      );
      if (row) {
        return row;
      }
    }
    // With cuts to forget, or not held: the transaction forgets them, or says the lease is lost.
    return this.guarded(async (tx) => {
      await this.wentOn(tx);
      return this.store.writeStep(tx, this.runId, key, write);
    });
  }

  /** Something is recorded since the last cut: the next is the first in a row again. */
  private async wentOn(tx: WorkflowDb) {
    if (this.execution.run.cuts > 0) {
      await this.store.forgetCuts(tx, this.runId);
      this.execution.run.cuts = 0;
    }
  }

  /** Leaves `execution.steps` to the caller: this transaction can still roll back. */
  private async writeCheckpoint(
    tx: WorkflowDb,
    key: string,
    attempts: number,
    encoded: Json,
    {
      startedWithTransaction = false,
      input,
    }: { startedWithTransaction?: boolean; input?: Json } = {},
  ) {
    const row = await this.store.writeStep(tx, this.runId, key, {
      status: "completed",
      attempts,
      output: encoded,
      error: null,
      startedWithTransaction,
      input,
    });
    await this.wentOn(tx);
    await this.fault("before-commit", key);
    return row;
  }

  step<T>(
    id: string,
    fn: (info: StepInfo) => Promise<T>,
    options: StepOptions<T> = {},
  ): Promise<T> {
    return this.limited(() =>
      this.inFlight(() => this.boundary(() => this.runStep(id, fn, options))),
    );
  }

  private async runStep<T>(
    id: string,
    fn: (info: StepInfo) => Promise<T>,
    options: StepOptions<T>,
  ): Promise<T> {
    const { key, known } = this.enter("step", id);
    if (known?.status === "completed") {
      return this.completed(key, known.output, options);
    }
    if (known?.status === "skipped") {
      return decode(known.output) as T;
    }
    if (known?.status === "failed") {
      throw stepFailure(known.error);
    }
    const info = {
      idempotencyKey: `${this.runId}:${key}`,
      attempt: (known?.attempts ?? 0) + 1,
    };
    const input = this.journalInput(options);
    const block = enclosingBlock.getStore();
    if (block?.tx) {
      return this.stepInBlock(key, info, fn, options, input, block, block.tx);
    }
    const { cuts } = this.execution.run;
    if (known?.status === "running" && cuts >= MAX_CUTS) {
      // For good, whatever attempts it has left: each one would cut the app again. The workflow
      // handles it as any failure of the step.
      const interrupted = new InterruptedError("step", cuts);
      return this.handleFailure(key, info.attempt, { ...options, attempts: 1 }, interrupted, input);
    }
    if (this.execution.deps.testTools?.stopsAt(this.runId, this.execution.slug, key)) {
      // Before its function: the journal shows what the step is about to work on. Behind the
      // status check of a step: a run paused or cancelled meanwhile stops as it is.
      await this.beginStep((tx) => this.store.pause(tx, this.runId, key, input));
      return this.throwSuspend();
    }
    this.execution.stepping = key;
    let result: Settled<StepRow>;
    try {
      result = await (options.transactional
        ? this.attemptInTransaction(key, info, fn, input)
        : this.attempt(key, info, fn, input));
    } finally {
      this.execution.stepping = undefined;
    }
    if (result.failed) {
      return this.handleFailure(key, info.attempt, options, result.error, input);
    }
    const row = result.value;
    this.execution.steps.set(key, row);
    await this.fault("after-checkpoint", key);
    // `row.output` is what Postgres stored: a first execution sees what its replays will.
    return this.completed(key, row.output, options);
  }

  /**
   * A step of a transaction block, in a savepoint: its failure undoes it alone, and the workflow may
   * catch it and go on. Without one, Postgres would refuse every statement after it. Its row is
   * written in the transaction of the block. Tried once: another attempt is a pause of the run.
   */
  private async stepInBlock<T>(
    key: string,
    info: StepInfo,
    fn: (info: StepInfo) => Promise<T>,
    options: StepOptions<T>,
    input: Json | undefined,
    block: TransactionBlock,
    tx: WorkflowDb,
  ): Promise<T> {
    this.execution.stepping = key;
    let failure: Failure | undefined;
    try {
      // Before its function, for its start in the journal: `now()` is that of the block.
      await engineCall(this.execution, () => this.writeStarted(tx, key, input));
      const row = await tx.transaction(async (savepoint) => {
        const result = await this.callFunction({ key, tx: savepoint }, info, fn);
        if (result.failed) {
          failure = result;
          throw result.error;
        }
        await this.fault("before-checkpoint", key);
        return this.store.writeStep(savepoint, this.runId, key, {
          status: "completed",
          attempts: info.attempt,
          output: result.value,
          error: null,
        });
      });
      return this.completed(key, row.output, options);
    } catch (error) {
      const swallowed = failure ? undefined : swallowedStatement(error);
      if (!failure && !swallowed) {
        throw haltOn(this.execution, error);
      }
      this.assertRunning();
      return await this.failInBlock(
        key,
        info,
        options,
        swallowed ?? failure?.error,
        input,
        block,
        tx,
      );
    } finally {
      this.execution.stepping = undefined;
    }
  }

  private async failInBlock<T>(
    key: string,
    info: StepInfo,
    options: StepOptions<T>,
    thrown: unknown,
    input: Json | undefined,
    block: TransactionBlock,
    tx: WorkflowDb,
  ): Promise<T> {
    const error = serializeError(thrown);
    const write = { attempts: info.attempt, error, input };
    if (options.onFailure?.action === "skip") {
      const output = this.checkedOutput(options.onFailure.value);
      const row = await engineCall(this.execution, () =>
        this.store.writeStep(tx, this.runId, key, { ...write, status: "skipped", output }),
      );
      return decode(row.output) as T;
    }
    const failed: StepWrite = { ...write, status: "failed" };
    // For a workflow that catches it and goes on: the replay of the block throws it again. This row
    // is kept only if the block commits, and it says so: a retry of the run then leaves it.
    const caught = { ...(error as Record<string, Json>), caughtIn: block.key };
    await engineCall(this.execution, () =>
      this.store.writeStep(tx, this.runId, key, { ...failed, error: caught }),
    );
    const failure = stepFailure(error);
    // The block is replayed on what Postgres said, which the journal's copy of the error lacks.
    if (isConflict(thrown)) failure.cause = thrown;
    block.failedStep = { key, write: failed, thrown: failure };
    throw failure;
  }

  /**
   * Several steps in one transaction. Committed, a replay runs its code again and finds
   * its steps recorded, as in a group; failed, a replay throws what it threw without running it.
   */
  transaction<T>(id: string, work: (ctx: EngineContext) => Promise<T>): Promise<T> {
    return this.boundary(() => this.runTransaction(id, work));
  }

  private async runTransaction<T>(
    id: string,
    work: (ctx: EngineContext) => Promise<T>,
  ): Promise<T> {
    this.assertOutsideTransaction("transaction");
    const { key, known } = this.enter("transaction", id);
    const limit = Promise.withResolvers<never>();
    const block: TransactionBlock = { key, calls: new CallsInFlight(), limit };
    // Open before anything is awaited: what starts beside it meanwhile is refused.
    this.execution.transaction = block;
    try {
      return await this.runBlock(block, known, id, work);
    } finally {
      this.execution.transaction = undefined;
    }
  }

  private async runBlock<T>(
    block: TransactionBlock,
    known: StepRow | undefined,
    id: string,
    work: (ctx: EngineContext) => Promise<T>,
  ): Promise<T> {
    const { key } = block;
    if (known?.status === "completed") {
      return this.inBlock(block, id, work);
    }
    if (known?.status === "failed") {
      throw stepFailure(known.error);
    }
    const { cuts } = this.execution.run;
    if (known?.status === "running" && cuts >= MAX_CUTS) {
      return this.failBlock(block, new InterruptedError("step", cuts));
    }
    if (
      this.execution.deps.testTools?.stopsAt(this.runId, this.execution.slug, key, { holds: true })
    ) {
      await this.beginStep((tx) => this.store.pause(tx, this.runId, key, undefined));
      return this.throwSuspend();
    }
    // Its own transaction, as for a transactional step: a cut in the block is counted on its row.
    await this.beginStep((tx) => this.writeStarted(tx, key, undefined));

    const undosFrom = this.execution.undos.length;
    let failure: Failure | undefined;
    let committed: { value: T; row: StepRow };
    const seen = new Set(this.execution.seen);
    const { done } = this.execution;
    const run = () =>
      this.store.transaction(async (tx) => {
        block.tx = tx;
        const result = await this.settle(() => this.inBlock(block, id, work));
        if (result.failed) {
          failure = result;
          throw result.error;
        }
        // Only now does anything lock the row of the run: held during the block, that lock would
        // stop the heartbeat (see Store.guard), and the lease would run out.
        await this.store.guard(tx, this.runId, this.leaseOwner);
        const row = await this.store.writeStep(tx, this.runId, key, {
          status: "completed",
          attempts: 1,
          error: null,
        });
        await this.wentOn(tx);
        await this.fault("before-commit", key);
        return { value: result.value, row };
      });
    try {
      committed = await replayingConflicts(this.execution.deps.logger, key, run, () => {
        // As if the block had not run: its keys are free again, its rows were rolled back.
        this.execution.seen = new Set(seen);
        this.execution.done = done;
        this.execution.undos.splice(undosFrom);
        this.scopes.delete(id);
        block.failedStep = undefined;
        failure = undefined;
      });
    } catch (error) {
      // Rolled back, its steps did nothing: there is nothing to undo.
      this.execution.undos.splice(undosFrom);
      const { fatal, halt } = this.execution;
      if (halt instanceof StepLimitReached) {
        // The block is over too: said on its row, which would stay running.
        return this.failBlock(block, halt);
      }
      if (fatal && !halt) {
        // A misuse of the engine in the block fails the run as it is, not as a failure of the engine.
        return this.failBlock(block, fatal);
      }
      this.assertRunning();
      const swallowed = failure ? undefined : swallowedStatement(error);
      if (!failure && !swallowed) {
        throw haltOn(this.execution, error);
      }
      return this.failBlock(block, swallowed ?? failure?.error);
    }
    this.execution.steps.set(key, committed.row);
    await this.fault("after-checkpoint", key);
    return committed.value;
  }

  private async inBlock<T>(
    block: TransactionBlock,
    id: string,
    work: (ctx: EngineContext) => Promise<T>,
  ): Promise<T> {
    const ran = enclosingBlock.run(block, () => work(this.scope(id) as DurableContext));
    const ended = await Promise.race([ran, block.limit.promise]).then(
      (value) => ({ failed: false, value }) as const,
      (error: unknown) => ({ failed: true, error }) as const,
    );
    if (block.calls.some) {
      this.execution.fatal ??= leftRunning(block.key);
      await block.calls.ended();
    }
    this.assertRunning();
    if (ended.failed) {
      throw ended.error;
    }
    return ended.value;
  }

  /** The rollback took the rows of its steps: that of the step it failed on is written again. */
  private async failBlock(block: TransactionBlock, thrown: unknown): Promise<never> {
    const { key, failedStep } = block;
    const error = serializeError(thrown);
    const row = await this.guarded(async (tx) => {
      await this.wentOn(tx);
      if (failedStep && failedStep.thrown === thrown) {
        await this.store.writeStep(tx, this.runId, failedStep.key, failedStep.write);
      }
      return this.store.writeStep(tx, this.runId, key, { status: "failed", attempts: 1, error });
    });
    this.execution.steps.set(key, row);
    this.assertRunning();
    throw stepFailure(error);
  }

  /** What a completed step gives. On a replay too, it puts its undo back on the list. */
  private completed<T>(key: string, stored: unknown, { undo }: StepOptions<T>): T {
    const output = decode(stored) as T;
    if (undo) {
      this.execution.undos.push({ key, run: (ctx) => undo(ctx, output) });
    }
    return output;
  }

  /** At least once: the function runs outside of any transaction, then its result is recorded. */
  private async attempt(
    key: string,
    info: StepInfo,
    fn: (info: StepInfo) => Promise<unknown>,
    input: Json | undefined,
  ): Promise<Settled<StepRow>> {
    // For the journal, and to check the lease before the effect.
    await this.startStep(key, input);

    const result = await this.callFunction({ key, emissions: new Map() }, info, fn);
    if (result.failed) {
      return result;
    }

    await this.fault("before-checkpoint", key);
    const row = await this.checkpoint(key, info.attempt, result.value);
    return { failed: false, value: row };
  }

  /** Exactly once: the function, its writes, its emissions and the checkpoint commit together. */
  private async attemptInTransaction(
    key: string,
    info: StepInfo,
    fn: (info: StepInfo) => Promise<unknown>,
    input: Json | undefined,
  ): Promise<Settled<StepRow>> {
    // Its own transaction: held during the function, the lock of the guard would stop the
    // heartbeat (see Store.guard). It also says which step runs, if the app is cut meanwhile.
    await this.beginStep((tx) => this.writeStarted(tx, key, input));
    // What the function threw, told apart from a failure of the checkpoint or of the commit.
    let failure: Failure | undefined;
    try {
      const run = () =>
        this.store.transaction(async (tx) => {
          const result = await this.callFunction({ key, tx }, info, fn);
          if (result.failed) {
            failure = result;
            throw result.error;
          }
          await this.fault("before-checkpoint", key);
          // Only now: held during the function, its lock would stop the heartbeat (see
          // Store.guard).
          await this.store.guard(tx, this.runId, this.leaseOwner);
          return this.writeCheckpoint(tx, key, info.attempt, result.value, {
            startedWithTransaction: true,
            input,
          });
        });
      // Refused for another transaction, it did nothing: not an attempt of the step.
      const row = await replayingConflicts(this.execution.deps.logger, key, run, () => {
        failure = undefined;
      });
      return { failed: false, value: row };
    } catch (error) {
      if (failure) {
        return failure;
      }
      const swallowed = swallowedStatement(error);
      if (swallowed) {
        return { failed: true, error: swallowed };
      }
      throw haltOn(this.execution, error);
    }
  }

  private async handleFailure<T>(
    key: string,
    attempts: number,
    options: StepOptions<T>,
    thrown: unknown,
    input: Json | undefined,
  ): Promise<T> {
    // The function of a step may have wrapped a halt in an error of its own, and hidden it.
    this.assertRunning();
    const error = serializeError(thrown);

    if (attempts < (options.attempts ?? 1) && !isFinal(thrown)) {
      // A retry is a sleep: the run is only claimed again when this is due, which is what spaces
      // the attempts. Doubled each time, but no further than Postgres can add to a date.
      const wakeInMs = Math.min(
        toMilliseconds(options.backoff ?? "1s") * 2 ** (attempts - 1),
        MAX_DURATION_MS,
      );
      await this.guarded(async (tx) => {
        await this.store.writeStep(tx, this.runId, key, {
          status: "pending",
          attempts,
          error,
          wakeInMs,
          input,
        });
        await this.store.suspend(tx, this.runId, "sleeping", key);
      });
      return this.throwSuspend();
    }

    if (options.onFailure?.action === "skip") {
      // Outside `guarded`: a value the codec refuses is a failure of the workflow.
      const output = this.checkedOutput(options.onFailure.value);
      const row = await this.recordEnded(key, {
        status: "skipped",
        attempts,
        output,
        error,
        input,
      });
      this.execution.steps.set(key, row);
      return decode(row.output) as T;
    }

    const row = await this.recordEnded(key, { status: "failed", attempts, error, input });
    this.execution.steps.set(key, row);
    throw stepFailure(error);
  }

  /** Lets only a failure of the workflow through as a value: a pause or a crash stays a throw. */
  private async settle<T>(work: () => Promise<T>): Promise<Settled<T>> {
    try {
      const value = await work();
      this.assertRunning();
      return { failed: false, value };
    } catch (error) {
      this.assertRunning();
      return { failed: true, error };
    }
  }

  /**
   * Not a JavaScript `finally`: the halt of a pause would go through it, and the block would run
   * at each pause. A replay comes back here, and finds what `catch` and `finally` did memoized.
   */
  try<T>(id: string, block: TryBlock<T>): Promise<T> {
    return this.limited(() => this.boundary(() => this.runTry(id, block)));
  }

  private async runTry<T>(id: string, block: TryBlock<T>): Promise<T> {
    this.enter("try", id);
    const { blocks, undos } = this.execution;
    const current: Block = { undosFrom: undos.length, catching: false };
    blocks.push(current);
    const { catch: handle } = block;
    let result: Settled<T>;
    try {
      result = await this.settle(() => block.steps(this.scope(`${id}.try`)));
      if (result.failed && handle) {
        const { error } = result;
        current.catching = true;
        result = await this.settle(() => handle(this.scope(`${id}.catch`), error));
      }
    } finally {
      blocks.pop();
    }
    await block.finally?.(this.scope(`${id}.finally`));
    if (result.failed) {
      throw result.error;
    }
    return result.value;
  }

  rollback({ scope = "block" }: RollbackOptions = {}): Promise<void> {
    return this.boundary(async () => {
      this.assertRunning();
      this.assertOutsideStep("rollback");
      this.assertOutsideTransaction("rollback");
      const block = this.execution.blocks.at(-1);
      if (!block?.catching) {
        this.refuse(new Error("ctx.rollback belongs in the catch of a ctx.try"));
      }
      await this.undoFrom(scope === "run" ? 0 : block.undosFrom);
    });
  }

  undoMark(): number {
    return this.execution.undos.length;
  }

  /** The rollback of `rollback()`: the catch it is in is the workflow's own. */
  undoTo(index: number): Promise<void> {
    return this.boundary(async () => {
      this.assertRunning();
      this.assertOutsideStep("rollback");
      this.assertOutsideTransaction("rollback");
      await this.undoFrom(index);
    });
  }

  /** The latest first. An undo that fails stops nothing: only a halt comes out of here. */
  async undoFrom(index: number) {
    const { undos } = this.execution;
    // Taken off first, as the steps of an undo put their own undos on the list: never run, these
    // are dropped after.
    const pending = undos.splice(index);
    for (const undo of pending.toReversed()) {
      await this.undo(undo);
    }
    undos.splice(index);
  }

  /** Its row says that it is over: a rollback, or a replay of one, does not come back to it. */
  private async undo({ key, run }: PendingUndo) {
    const undoKey = `undo:${key}`;
    if (this.execution.steps.has(undoKey)) {
      return;
    }
    // A run cancelled or paused meanwhile undoes nothing more: cancelled, nothing is undone;
    // paused, the rollback goes on once it is resumed.
    await this.beginStep(async () => undefined);
    const result = await this.settle(() => {
      const ctx = new DurableContext(this.execution, undoKey);
      return inPlace(ctx, () => run(ctx));
    });
    if (result.failed) {
      this.execution.deps.logger.warn(
        { err: result.error, runId: this.runId, stepKey: key },
        "A step could not be undone",
      );
    }
    await this.guarded((tx) =>
      this.store.writeStep(tx, this.runId, undoKey, {
        attempts: 1,
        ...(result.failed
          ? { status: "failed" as const, error: serializeError(result.error) }
          : { status: "completed" as const }),
      }),
    );
  }

  sleep(id: string, duration: Duration): Promise<void> {
    return this.boundary(() => this.runSleep(id, duration));
  }

  private async runSleep(id: string, duration: Duration): Promise<void> {
    this.assertOutsideTransaction("sleep");
    const { key, known } = this.enter("sleep", id);
    if (known?.status === "completed") {
      return;
    }
    if (known) {
      // The run was only claimed once this was due, so this normally ends the sleep. Postgres has
      // the last word: if it says no, the run goes back to sleep until the same time.
      const finished = await this.guarded((tx) => this.store.finishIfDue(tx, this.runId, key));
      if (finished) {
        this.execution.steps.set(key, finished);
        return;
      }
    }
    // Outside `guarded`: an invalid duration is a failure of the workflow, not of the engine.
    const wakeInMs = toMilliseconds(duration);
    await this.fault("before-suspend", key);
    await this.guarded(async (tx) => {
      if (!known) {
        await this.store.writeStep(tx, this.runId, key, {
          kind: "sleep",
          status: "pending",
          wakeInMs,
        });
      }
      await this.store.suspend(tx, this.runId, "sleeping", key);
    });
    return this.throwSuspend();
  }

  waitFor<T>(id: string, event: string, options: WaitOptions): Promise<T | null> {
    return this.boundary(() => this.runWaitFor<T>(id, event, options));
  }

  private async runWaitFor<T>(id: string, event: string, options: WaitOptions): Promise<T | null> {
    this.assertOutsideTransaction("waitFor");
    const { key, known } = this.enter("waitFor", id);
    if (known?.status === "completed") {
      return decode(known.output) as T | null;
    }

    if (!known) {
      // Before any guarded write: what throws inside one halts the run. An undeclared event or a
      // match the codec refuses, or that has no value somewhere, must fail the workflow instead.
      this.execution.deps.registry.requireEvent(event);
      const timeoutMs = toMilliseconds(options.timeout);
      if (options.match) {
        assertMatchDefined(options.match, "match");
      }
      // Encoded as the payloads are, since `@>` compares what is stored.
      const match = options.match && encode(options.match);
      // Committed before looking for an emission: one that comes after the look finds the wait.
      await this.guarded((tx) =>
        this.store.registerWait(tx, this.runId, key, { event, match, timeoutMs }),
      );
      await this.fault("wait-registered", key);
    }

    // One transaction: a release between the look and the suspension would find the run still
    // `running`, not wake it, and leave it suspended until the timeout.
    const settled = await this.guarded(async (tx) => {
      const row = await this.store.settleWait(tx, this.runId, key);
      if (!row) {
        await this.fault("before-suspend", key);
        await this.store.suspend(tx, this.runId, "waiting", key);
      }
      return row;
    });
    if (!settled) {
      return this.throwSuspend();
    }
    this.execution.steps.set(key, settled);
    return decode(settled.output) as T | null;
  }

  emit(event: string, payload: unknown): Promise<void> {
    return this.limited(() =>
      this.inFlight(() => this.boundary(() => this.runEmit(event, payload))),
    );
  }

  private async runEmit(event: string, payload: unknown): Promise<void> {
    this.assertRunning();
    const encoded = this.execution.deps.registry.encodePayload(event, payload);
    const step = runningStep.getStore();

    if (!step) {
      this.assertInOpenBlock(`The emission of ${event}`);
    }

    // It commits, or rolls back, with its step or its block: nothing to remember.
    const within = step ?? enclosingBlock.getStore();
    if (within?.tx) {
      if (!step) {
        this.count(this.prefix);
      }
      // On its connection: a second one, asked of a pool the blocks may have emptied, would wait.
      await this.assertChain(event, within.tx);
      await this.store.insertOccurrence(within.tx, event, encoded, {
        runId: this.runId,
        stepKey: within.key,
      });
      return;
    }
    if (within && !step) {
      // The replay of a block that committed, and its emissions with it.
      return;
    }

    // Numbered inside what is replayed as a whole: a step that is not run again on a replay
    // would otherwise shift the numbers of the emissions after it.
    const ranks = step?.emissions ?? this.emissions;
    const rank = ranks.get(event) ?? 0;
    ranks.set(event, rank + 1);
    const key = step ? `${step.key}.emit:${event}#${rank}` : this.key(`emit:${event}#${rank}`);
    if (!step) {
      this.count(key);
    }
    if (this.execution.steps.get(key)?.status === "completed") {
      return;
    }
    await this.assertChain(event);
    const row = await this.guarded(async (tx) => {
      await this.store.insertOccurrence(tx, event, encoded, { runId: this.runId, stepKey: key });
      return this.store.writeStep(tx, this.runId, key, { status: "completed", attempts: 1 });
    });
    this.execution.steps.set(key, row);
  }

  launch(workflow: string, input: unknown): Promise<void> {
    return this.boundary(() => this.runLaunch(workflow, input));
  }

  private async runLaunch(workflow: string, input: unknown): Promise<void> {
    this.assertRunning();
    // Refused here, in the run that launches: a bad input is its failure, not a run that never
    // starts.
    this.execution.deps.registry.latest(workflow).input.parse(input);
    const step = runningStep.getStore();
    // The run it starts would outlive a rollback of the step: an event, which commits with it, is
    // what a transactional step sends.
    if (step?.tx) throw new Error("launch() is not for a transactional step: emit an event");
    this.assertOutsideTransaction("launch");
    const ranks = step?.emissions ?? this.emissions;
    const name = `launch:${workflow}`;
    const rank = ranks.get(name) ?? 0;
    ranks.set(name, rank + 1);
    const key = step ? `${step.key}.${name}#${rank}` : this.key(`${name}#${rank}`);
    if (!step) {
      this.count(key);
    }
    if (this.execution.steps.get(key)?.status === "completed") {
      return;
    }
    const { maxEventChain } = this.execution;
    const chain = await this.chain();
    if (chain.length >= maxEventChain) {
      throw new EventChainTooLong(`${workflow} was not launched`, maxEventChain, chain);
    }
    // The idempotency key makes a replay after a crash between the two writes find the run it
    // already started instead of starting a second one.
    const wakeUp = await this.store.createRun(workflow, encode(input), `${this.runId}:${key}`);
    await this.execution.deps.wake([wakeUp]);
    const row = await this.guarded((tx) =>
      this.store.writeStep(tx, this.runId, key, { status: "completed", attempts: 1 }),
    );
    this.execution.steps.set(key, row);
  }
}

function outcomeOf(execution: Execution, halt: Error): ExecutionOutcome {
  if (halt instanceof Suspend) {
    return "suspended";
  }
  if (halt instanceof Stopped) {
    return "stopped";
  }
  if (halt instanceof LeaseLost) {
    return "lease-lost";
  }
  if (halt instanceof Interrupted) {
    execution.deps.logger.warn(
      { err: halt.cause, runId: execution.run.id },
      "The execution of a run was interrupted",
    );
  }
  return "crashed";
}

async function recordEnd(
  execution: Execution,
  write: () => Promise<boolean>,
  outcome: ExecutionOutcome,
): Promise<ExecutionOutcome> {
  try {
    return (await write()) ? outcome : "lease-lost";
  } catch (error) {
    return outcomeOf(execution, haltOn(execution, error));
  }
}

/** Once a run is over, the next of its line goes. Not done, the catch-up task does it. */
async function passTurn({ store, logger, wake }: RunnerDeps, runId: string, turn: Turn) {
  try {
    const next = await store.passTurn(runId, turn);
    if (next.length > 0) {
      await wake(next);
    }
  } catch (error) {
    logger.warn({ err: error, runId }, "The next run of a line could not be woken: catch-up will");
  }
}

/**
 * Claims a run and replays it as far as it can go. Never throws for what the workflow does.
 * `dueAt` comes with a wake-up: see `Store.claim`.
 */
export async function executeRun(
  deps: RunnerDeps,
  runId: string,
  dueAt?: string,
): Promise<ExecutionOutcome> {
  const { store, registry, logger, faults, heartbeatMs } = deps;

  // Before the claim: a worker without this version's code must leave the run due for another
  // one.
  const identity = await store.workflowOf(runId);
  if (!identity) {
    return "not-claimed";
  }
  const workflow = registry.workflow(identity.slug, identity.version);
  if (!workflow) {
    // Left due for a process that has the code, unless none alive has it: then it is blocked,
    // which shows, until a process with its version says it is alive.
    const blocked = await store.block(runId);
    logger.warn(
      { runId, ...identity },
      blocked
        ? "No process alive has the code of this version of the workflow: the run is blocked"
        : "No code for this version of the workflow here",
    );
    return "not-claimed";
  }
  const run = await store.claim(runId, dueAt);
  if (!run) {
    return "not-claimed";
  }

  let stopped = Promise.withResolvers<"stopped">();
  const execution: Execution = {
    deps,
    run,
    slug: identity.slug,
    steps: new Map(),
    seen: new Set(),
    undos: [],
    blocks: [],
    done: 0,
    maxSteps: workflow.maxSteps ?? MAX_STEPS_OF_RUN,
    maxEventChain: workflow.maxEventChain ?? MAX_EVENT_CHAIN,
    stop: () => stopped.resolve("stopped"),
  };
  const context = new DurableContext(execution, "");
  const heartbeat = setInterval(() => {
    store.renewLease(runId, run.leaseOwner).then(
      (held) => {
        if (!held) {
          execution.halt ??= new LeaseLost();
        }
      },
      (error: unknown) => logger.warn({ err: error, runId }, "A lease could not be renewed"),
    );
  }, heartbeatMs);

  let turn: Turn | undefined;
  /** Its end recorded, the turn of the run goes to the next. */
  const end = async (write: () => Promise<boolean>, outcome: ExecutionOutcome) => {
    const recorded = await recordEnd(execution, write, outcome);
    if (turn && recorded === outcome) {
      await passTurn(deps, runId, turn);
    }
    return recorded;
  };

  try {
    await engineCall(execution, async () => {
      await faults?.at({ point: "after-claim", runId });
      for (const step of await store.loadSteps(runId)) {
        execution.steps.set(step.stepKey, step);
      }
    });
    // The step it was cut in fails at its place in the workflow, which may handle it. Cut outside
    // of a step, or once more since on the way to it, the run fails as it is.
    const inStep = [...execution.steps.values()].some((step) => step.status === "running");
    if (run.cuts > MAX_CUTS || (run.cuts === MAX_CUTS && !inStep)) {
      throw new InterruptedError("run", run.cuts);
    }
    const input = workflow.input.parse(decode(run.input));
    const line = turnOf(workflow, input);
    if (line) {
      if (!(await engineCall(execution, () => store.takeRunTurn(run, line)))) {
        return "not-its-turn";
      }
      turn = line;
    }
    // After a halt, the code of the workflow waits forever: the runner goes on without it.
    const ended = await Promise.race([
      inPlace(context, () => workflow.run(context, input as never)).then((value) => ({ value })),
      stopped.promise,
    ]);
    if (execution.halt instanceof StepLimitReached) {
      // Not a pause: the run fails on it, and undoes what it did as any failure.
      const limit = execution.halt;
      delete execution.halt;
      // It was stopped to get here: the undos wait for a stop of their own, or they are not waited.
      stopped = Promise.withResolvers();
      throw limit;
    }
    if (ended === "stopped" || execution.halt) {
      return outcomeOf(execution, execution.halt ?? new Suspend());
    }
    if (execution.fatal) {
      throw execution.fatal;
    }
    const output = encode(ended.value);
    return await end(() => store.completeRun(runId, run.leaseOwner, output), "completed");
  } catch (error) {
    // Only a failure undoes anything: after a pause or a crash, the run resumes.
    if (!execution.halt && workflow.rollbackOnFailure) {
      // Only a halt can come out of this, and the execution has kept it; an undo written by the
      // workflow waits forever after one.
      await Promise.race([context.undoFrom(0).catch(() => undefined), stopped.promise]);
    }
    if (execution.halt) {
      return outcomeOf(execution, execution.halt);
    }
    // An error of the engine the workflow caught is what the run fails on.
    const failure = execution.fatal ?? error;
    return await end(() => store.failRun(runId, run.leaseOwner, serializeError(failure)), "failed");
  } finally {
    clearInterval(heartbeat);
  }
}
