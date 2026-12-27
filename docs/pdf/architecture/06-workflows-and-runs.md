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
| Attempt, retry | A step is tried once unless you ask for more `attempts`; the wait between tries doubles each time, from the `backoff` you give                  |
| Version        | A number on the workflow; it goes up when a change would break the runs under way (see Versions below)                                          |

A workflow starts in one of three ways:

|                   | HTTP request                   | Event             | Schedule          |
| ----------------- | ------------------------------ | ----------------- | ----------------- |
| Who waits         | The caller, for the answer     | Nobody            | Nobody            |
| Recorded as a run | No                             | Yes, step by step | Yes, step by step |
| After a crash     | The request fails              | The run resumes   | The run resumes   |
| Sleep and wait    | Refused: a request cannot wait | Allowed           | Allowed           |

A workflow started by an HTTP request runs inside the request and leaves no run. For long work, let the request emit an event and answer at once.

## A tiny real example

A workflow in a generated project is a class of a NestJS API (NestJS: the Node framework of the project; a class marked `@Workflow` can receive other classes in its constructor). This one, `ship-order`, starts when the event `order.paid` arrives: it labels the parcel (up to 3 attempts), waits an hour, then waits up to 7 days for the event `order.delivered`. If 7 days pass with no matching event, `waitFor` gives back `null` and the workflow carries on.

```ts
// apps/api/src/orders/workflows/ship-order.workflow.ts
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

Imports are left out. The two events are one line each in their own files (`defineEvent("order.paid", z.object({ orderId: z.int() }))`), and `Carrier` is your own class that talks to the carrier. A module declares the events and the workflow; there is no list of workflows to keep, since the engine discovers every `@Workflow` class of the modules the application imports. To emit the event from anywhere, call `engine.emit("order.paid", { orderId: 1 })`.

## Replay: the idea that makes it work

Each time a run resumes, its `run` method starts again **from the top**. The engine does not remember a position in the code. Instead, each step has a _key_ (by default its method name). When the code reaches a step that is already in the journal, the engine returns the recorded result instead of running it again. When it reaches a step that is not, it runs it, then records it. `sleep` and `waitFor` are not steps, but the engine records them in the same way, under keys of their own; when one must wait, the run is given back and nothing is held in memory.

This explains the rules to follow:

1. **Every effect goes in a step.** Code outside steps runs again at each resume, so a clock read, a random number, an HTTP call or a database write outside a step would happen twice.
2. **A step may run twice.** If the process dies after the effect and before the record, the step starts again. For an outside service, pass `stepInfo().idempotencyKey`, a key that stays the same at each attempt; for a database write, use `transactional: true`, so the write and the record happen together.
3. **One step at a time**, each with `await`. Steps are recorded in order, so two at once would have no stable order to replay: `Promise.all` is refused. Write one `await` after another.
4. **No state on `this`**: one class instance serves all runs.
5. A step returns plain data (JSON, dates, `BigInt`), 256 KiB at most by default.

Failures are handled where you decide. A step has `attempts` (1 by default) and a `backoff`: three attempts with a backoff of 1 second wait 1 s, then 2 s, so two waits. When every attempt has failed, the error goes up into the workflow; `onFailure: { action: "skip", value }` continues with a fallback instead. A step can name an `undo` method: when a later step fails, the engine calls the undo methods from the latest to the oldest. An undo may itself run more than once, so it must be safe to repeat.

## The life of a run

![The life of a run: started, steps recorded, a wait, a resume, a retry and the end.](figures/06-run-life.svg)

A run has a status; the figure shows four of them in bold. In the console they are: **Queued**, **Running**, **Asleep** (until a date), **Waiting for an event**, **Paused** (by someone), **Blocked, version missing**, **Completed**, **Failed**, **Cancelled**. The monitoring page of an environment counts them.

![The monitoring page: the applications of Dev, the runs unfinished or late, and the runs per hour by outcome.](../../user/images/en/runs-monitoring.webp)

Notice the failed runs in red, next to the completed ones. From a run's page you can **Cancel** it, **Pause** and **Resume** it, **Retry** a failed run from the step that failed (finished steps are not redone), or **Relaunch** it as a new run with the same input (every step runs again).

## How the engine works

PostgreSQL holds all the state: the runs, the journal of steps, the events, the versions of workflows. Valkey, through a job queue, holds only wake-up messages such as "a run is due". If Valkey is emptied or goes away, the engine loses no run: it looks in PostgreSQL every second for what must go on.

![The layers: workflow code, the engine, PostgreSQL that holds the truth, Valkey that only wakes it.](figures/06-layers.svg)

The engine has three duties, which can live in one process or many:

- **The worker** takes a run for a limited time, a _lease_, and extends it while it works. If the worker dies, the lease expires and another takes the run. A step that cuts the application off several times in a row, with nothing recorded in between, is failed: it would do it again at each restart.
- **The dispatcher** delivers events: it creates the runs they start and unblocks the waits.
- **The catch-up task** finds finished sleeps, expired timeouts, dead workers and lost wake-ups.

Several applications of a project share the database, each with its own engine, and each takes only the runs of its own workflows. An event emitted by one application starts the workflows subscribed to it in the others, through the database.

## Guarantees and limits

| Guarantee or limit | Detail                                                                                                                                                                                                                                                              |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| External effects   | At least once: a step can repeat, so give it the idempotency key                                                                                                                                                                                                    |
| Database steps     | Exactly once: the write, the step record and the events emitted share one transaction                                                                                                                                                                               |
| One run at a time  | `oneAtATime: "<field>"` makes runs queue per value of an input field, for a read-decide-write sequence (such as booking a piece of equipment) where two parallel runs would both read "free" . In a request, a run waits its turn for a short time, then is refused |
| Transaction block  | `transaction(name, fn)` keeps the writes of several steps together or not at all; it refuses `sleep` and `waitFor`                                                                                                                                                  |
| Idempotency key    | A request carries an `Idempotency-Key` header: the same key and input gives the first answer, for 24 hours, as Stripe does                                                                                                                                          |
| Steps per run      | 10 000 at most (`maxSteps`); past it, the run fails                                                                                                                                                                                                                 |
| Event chain        | 20 links at most (`maxEventChain`): an event that starts a run that emits an event that starts a run… Both limits stop a workflow that loops on itself; a workflow can set its own                                                                                  |
| Retention          | By default, finished runs are deleted after 90 days (`RUN_RETENTION_DAYS`, `0` keeps all), because personal data may not be kept longer than needed (GDPR)                                                                                                          |
| Schedule           | One run when a worker is back after missed times, not one per missed time                                                                                                                                                                                           |

### Versions

A durable run keeps the code it started with. Adding a step at the end disturbs no run in progress, but removing or moving a step does. The tool then gives the workflow a new version at the commit and keeps the old code beside it, in `<workflow>.v<N>.workflow.ts`, for the runs that still need it. If the old code is gone, those runs are **Blocked, version missing** until it is restored.

## The same code, shown as a flowchart

The console draws a workflow as a flowchart, and edits it, because it reads the TypeScript. It never keeps a second description: the code is the truth. A step the tool cannot read as a block stays visible as a **Code** block, and is left as written.

![A workflow shown as a flowchart in the console. This is another example than ship-order, a vaccination reminder: its trigger, its steps, a condition and its end.](../../user/images/en/visual-editor-flowchart.webp)

On this flowchart, the lightning block is the trigger (here an event), a _Code step_ is an ordinary step method, _If_ splits into _Then_ and _Otherwise_, the moon is a `sleep`, and the flag is the end: this one says there is no response, since an event started it. A step shows its settings, such as _2 attempts_, and the actions it holds.

## In the code

- `packages/generator/base/packages/workflow/`: the engine, with a `README.md` that explains each primitive. Start at `src/engine.ts`.
- `packages/generator/base/apps/api/src/workflows/`: `@Workflow` and `WorkflowsModule`.
- `docs/user/workflows.md`, `runs.md`, `events-and-flow.md`: the user's side.
- `docs/nocode/steps-as-methods.md`: why a step is an ordinary method.
