# Workflows and runs

_In short: a workflow is a function of your project written as a list of steps. The engine writes down each finished step in PostgreSQL, so after a crash, a restart or a week of waiting, the run carries on where it stopped, without doing finished work again. Valkey only wakes the engine up: if it is emptied, nothing is lost._

## The problem a workflow solves

Some work takes time or has several effects: wait for a payment, call a carrier, remind the customer three days later. A plain function cannot do it: if the server restarts halfway, everything held in memory is gone. A queue of jobs does not help much either: a failed job starts again from the beginning, and nothing remembers how far it got.

A **workflow** is code that the engine can stop and resume. You write it as ordinary TypeScript, with `if`, loops and `try`. The engine records what has happened in a database, the _journal_.

## The vocabulary

| Term           | Meaning                                                                                                                                         |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Workflow       | The code: a class with a `run` method, identified by a `slug` such as `ship-order`                                                              |
| Run            | One execution of a workflow, with its own input, status and journal                                                                             |
| Step           | A unit of work whose result the engine records: a `@Step` method. Its effects (calls, writes) go here                                           |
| Event          | A named message with a typed content, such as `order.paid`. A workflow can be started by one, wait for one, or emit one                         |
| Wait           | `waitFor`: the run pauses until a matching event arrives, or a timeout ends                                                                     |
| Sleep          | `sleep`: the run pauses for a duration such as `"30s"` or `"1h"` (units `ms`, `s`, `m`, `h`, `d`), holding no process                           |
| Schedule       | A trigger of type `cron`: a schedule in the usual five-field _cron_ form (`0 6 * * *` is every day at 06:00) and a time zone start the workflow |
| Attempt, retry | A step may be tried several times; the delay between tries doubles each time                                                                    |
| Version        | A number on the workflow; it goes up when a change would break the runs under way (see Versions below)                                          |

A workflow starts in one of three ways:

|                   | HTTP request                   | Event             | Schedule          |
| ----------------- | ------------------------------ | ----------------- | ----------------- |
| Who waits         | The caller, for the answer     | Nobody            | Nobody            |
| Recorded as a run | No                             | Yes, step by step | Yes, step by step |
| After a crash     | The request fails              | The run resumes   | The run resumes   |
| Sleep and wait    | Refused: a request cannot wait | Allowed           | Allowed           |

A workflow started by an HTTP request runs inside the request and leaves no run; the console only counts its calls. For long work, let the request emit an event and answer at once. Such a workflow is declared with `trigger: { type: "http" }`, and a controller calls it with `this.workflows.run(MyWorkflow, body)`.

## A tiny real example

This is how a NestJS API of a generated project writes a workflow. NestJS is the Node framework the project uses: a _module_ declares what belongs together, and a class marked `@Injectable` or `@Workflow` can receive other classes in its constructor.

The two events, one file each:

```ts
// apps/api/src/orders/events/order-paid.event.ts
import { defineEvent } from "@repo/workflow";
import { z } from "zod";

export const orderPaid = defineEvent("order.paid", z.object({ orderId: z.int() }));
```

```ts
// apps/api/src/orders/events/order-delivered.event.ts
import { defineEvent } from "@repo/workflow";
import { z } from "zod";

export const orderDelivered = defineEvent("order.delivered", z.object({ orderId: z.int() }));
```

The workflow: label the parcel (up to 3 attempts), wait an hour, then wait up to 7 days for the delivery event. `Carrier` is your own class that talks to the carrier's service; it is not shown. If 7 days pass with no matching event, `waitFor` gives back `null` and the workflow carries on.

```ts
// apps/api/src/orders/workflows/ship-order.workflow.ts
import { Inject } from "@nestjs/common";
import { sleep, Step, stepInfo, waitFor } from "@repo/workflow";
import type { z } from "zod";

import { Carrier } from "#src/orders/carrier";
import { orderDelivered } from "#src/orders/events/order-delivered.event";
import { orderPaid } from "#src/orders/events/order-paid.event";
import { Workflow, type WorkflowRun } from "#src/workflows/workflow.decorator";

@Workflow({
  slug: "ship-order",
  trigger: { type: "event", event: orderPaid.name },
  input: orderPaid.schema,
})
export class ShipOrderWorkflow implements WorkflowRun<z.output<typeof orderPaid.schema>> {
  constructor(@Inject(Carrier) private readonly carrier: Carrier) {}

  async run(input: z.output<typeof orderPaid.schema>) {
    await this.label(input.orderId);
    await sleep("1h", { key: "coolDown" });
    return waitFor(orderDelivered, { match: { orderId: input.orderId }, timeout: "7d" });
  }

  @Step({ attempts: 3, backoff: "1s" })
  async label(orderId: number) {
    return this.carrier.createLabel(orderId, stepInfo().idempotencyKey);
  }
}
```

The module that declares it, so the engine finds it when the application starts:

```ts
// apps/api/src/orders/orders.module.ts
import { Module } from "@nestjs/common";

import { Carrier } from "#src/orders/carrier";
import { orderDelivered } from "#src/orders/events/order-delivered.event";
import { orderPaid } from "#src/orders/events/order-paid.event";
import { ShipOrderWorkflow } from "#src/orders/workflows/ship-order.workflow";
import { WorkflowsModule } from "#src/workflows/workflows.module";

@Module({
  imports: [WorkflowsModule.forFeature({ events: [orderPaid, orderDelivered] })],
  providers: [Carrier, ShipOrderWorkflow],
})
export class OrdersModule {}
```

There is no list of workflows to keep: the engine discovers every `@Workflow` class of the modules the application imports. To emit the event from anywhere in the application, call `engine.emit("order.paid", { orderId: 1 })`.

## Replay: the idea that makes it work

Each time a run resumes, its `run` method starts again **from the top**. The engine does not remember a position in the code. Instead, each step has a _key_ (by default its method name). When the code reaches a step that is already in the journal, the engine returns the recorded result instead of running it again. When it reaches a step that is not, it runs it, then records it. `sleep` and `waitFor` are not steps, but the engine records them in the same way, under keys of their own; when one must wait, the run is given back and nothing is held in memory.

This explains the rules to follow:

1. **Every effect goes in a step.** Code outside steps runs again at each resume, so a clock read, a random number, an HTTP call or a database write outside a step would happen twice.
2. **A step may run twice.** If the process dies after the effect and before the record, the step starts again. For an outside service, pass `stepInfo().idempotencyKey`, a key that stays the same at each attempt; for a database write, use `transactional: true`, so the write and the record happen together.
3. **One step at a time**, each with `await`. Steps are recorded in order, so two at once would have no stable order to replay: `Promise.all` is refused. Write one `await` after another.
4. **No state on `this`**: one class instance serves all runs.
5. A step returns plain data (JSON, dates, `BigInt`), 256 KiB at most by default.

Failures are handled where you decide. A step has `attempts` and a `backoff`. When every attempt has failed, the error goes up into the workflow; `onFailure: { action: "skip", value }` continues with a fallback instead. A step can name an `undo` method: when a later step fails, the engine calls the undo methods from the latest to the oldest. An undo may itself run more than once, so it must be safe to repeat.

## The life of a run

![The life of a run: started, steps recorded, a wait, a resume, a retry and the end.](figures/06-run-life.svg)

A run has a status; the figure shows four of them in bold. In the console they all read: **Queued**, **Running**, **Asleep** (until a date), **Waiting for an event**, **Paused** (by someone), **Blocked, version missing**, **Completed**, **Failed**, **Cancelled**. From a run's page you can **Cancel** it, **Pause** and **Resume** it, **Retry** a failed run from the step that failed (finished steps are not redone), or **Relaunch** it as a new run with the same input (every step runs again).

## How the engine works

PostgreSQL holds all the state, in its own schema called `wf`. Its tables include `runs`, `steps` (the journal), `events`, `workflows` and `workflow_versions`, and `instances` (the running processes).

Valkey, through BullMQ (a Node job queue), holds only wake-up messages: "a run is due". If Valkey is emptied or goes away, the engine loses no run, because the _catch-up task_ looks in PostgreSQL every second for what must go on.

![The layers: workflow code, the engine, PostgreSQL that holds the truth, Valkey that only wakes it.](figures/06-layers.svg)

`engine.start()` runs three duties, which can live in one process or many:

- **The worker** takes a run for a limited time, a _lease_, and extends it while it works. If the worker dies, the lease expires and another worker takes the run. If the application is cut off three times in a row inside one step with nothing recorded in between, that step is failed: it would cut the application off again at each restart.
- **The dispatcher** delivers events: it creates the runs they start and unblocks the waits. It is woken by a notification that PostgreSQL itself sends, with a periodic sweep in case a notification is lost.
- **The catch-up task** finds finished sleeps, expired timeouts, dead workers and lost wake-ups.

Delays and leases are compared with the clock of PostgreSQL only, never with that of a worker, so machines with different clocks agree.

Several applications of a project share the database, but each has its engine, its own queue of wake-ups (`wf-wake-<id>`) and one for schedules, and only takes the runs of its own workflows. An event emitted by one application starts the workflows subscribed to it in the others, through the database.

## Guarantees and limits

| Guarantee or limit | Detail                                                                                                                                                                                                                                                                            |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| External effects   | At least once: a step can repeat, so give it the idempotency key                                                                                                                                                                                                                  |
| Database steps     | Exactly once: the write, the step record and the events emitted share one transaction                                                                                                                                                                                             |
| One run at a time  | `oneAtATime: "<field>"` makes runs queue per value of an input field, for a read-decide-write sequence (such as booking a piece of equipment) where two parallel runs would both read "free" (ADR 0031). In a request, a run waits its turn for up to 30 seconds, then is refused |
| Transaction block  | `transaction(name, fn)` keeps the writes of several steps together or not at all; it refuses `sleep` and `waitFor`                                                                                                                                                                |
| Idempotency key    | A request carries an `Idempotency-Key` header: the same key and input gives the first answer, for 24 hours (ADR 0060)                                                                                                                                                             |
| Steps per run      | 10 000 at most (`maxSteps`); past it, the run fails                                                                                                                                                                                                                               |
| Event chain        | 20 links at most (`maxEventChain`): an event that starts a run that emits an event that starts a run…                                                                                                                                                                             |
| Retention          | Finished runs are deleted after 90 days (`RUN_RETENTION_DAYS`, `0` keeps all)                                                                                                                                                                                                     |
| Schedule           | One run when a worker is back after missed times, not one per missed time                                                                                                                                                                                                         |

### Versions

A durable run keeps the code it started with. Adding a step at the end disturbs no run in progress, but removing or moving a step does. The tool then gives the workflow a new version at the commit and keeps the old code beside it, in `<workflow>.v<N>.workflow.ts`, for the runs that still need it. If the old code is gone, those runs are **Blocked, version missing** until it is restored.

## The same code, shown as a flowchart

The console draws a workflow as a flowchart, and edits it, because it reads the TypeScript above. It never keeps a second description: the code is the truth. A step the tool cannot read as a block stays visible as a **Code** block, and is left as written.

![A workflow shown as a flowchart in the console: its trigger, its steps, a condition and its end.](../../user/images/en/visual-editor-flowchart.webp)

On this flowchart, the lightning block is the trigger (here an event), a _Code step_ is an ordinary step method, _If_ splits into _Then_ and _Otherwise_, the moon is a `sleep`, and the flag is the end: this one says there is no response, since an event started it. A step shows its settings, such as _2 attempts_, and the actions it holds. The design of steps as ordinary methods is explained in `docs/nocode/steps-as-methods.md` (ADR 0023).

## In the code

- `packages/generator/base/packages/workflow/`: the engine, with a `README.md` that explains each primitive. Start at `src/engine.ts`, `runner.ts` and `store.ts`.
- `packages/generator/base/packages/workflow/src/tables/`: the tables of the schema `wf`.
- `packages/generator/base/apps/api/src/workflows/`: `@Workflow` and `WorkflowsModule`.
- `packages/queue`: the queues on Valkey.
- `docs/user/workflows.md`, `runs.md`, `events-and-flow.md`: the user's side.
- `docs/nocode/design.md` and `docs/nocode/steps-as-methods.md`.
- ADR 0016, 0023, 0031, 0056, 0060, 0077, 0078, 0082 and 0085 in `docs/decisions/`.
