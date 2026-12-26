# 0097. Events and workflows brought by an extension

Date: 26 December 2026. Status: accepted, not built (#1856, feature #1849).

The owner approved the writing on the author's side. They have been shown the diagram below and have
not approved it yet: no code is written before they do. This record lifts the refusal of the
`workflow` operation in ADR 0076, builds `workflow.events@1`, which that record left for later, and
completes ADR 0022 (versions of a workflow) and ADR 0096 (short writing of extensions).

## Context

An extension brings routes, nodes, tables and hooks. It cannot bring an event nor a workflow: the
plan has a `workflow` operation, but no application has a point that takes it, so the install is
refused (`missingHookPoints`). An extension such as Stripe needs both: a call of Stripe becomes an
event that the workflows of the project can start on, and the extension may have a workflow of its own.

The writing was approved on 25 December 2026 and does not change here:

```ts
// src/payment-received.event.ts
import { event } from "@neithly/sdk";
import { z } from "zod";

export default event("Payment received", { orderId: z.string(), amount: z.number() });
```

```ts
// src/thank-customer.workflow.ts
import { workflow } from "@neithly/sdk";

import paymentReceived from "./payment-received.event";
import { sendReceipt } from "./send-receipt";

export default workflow(
  "Thank the customer",
  { on: paymentReceived },
  async ({ input, step, sleep }) => {
    await step("Send the receipt", () => sendReceipt(input.orderId), { attempts: 3 });
    await sleep("7d");
  },
);
```

A route or a node sends it with `await emit(paymentReceived, body)`. A workflow at a fixed time says
`every: "day at 8:00"` in place of `on`.

Three things are open: what the engine knows these by, since the names above are only displayed; how
they reach the engine of a project; and what happens to the runs under way when the extension is
updated.

## Decision

### The engine of the project runs them

There is no second engine. An event and a workflow of an extension become a `defineEvent` and a
workflow of the engine of the generated project (ADR 0016), beside its own. Resuming after a restart,
retries, the limits (ADR 0082), the retention (ADR 0085), the admin API and the switch that turns a
workflow off then apply to them with no code of their own.

### Names: the file for the engine, the text for people

| Thing    | Known by the engine as    | Comes from                                                |
| -------- | ------------------------- | --------------------------------------------------------- |
| Event    | `stripe.payment_received` | the name of the extension, then that of the file          |
| Workflow | `stripe--thank-customer`  | the same; two dashes, which the tool never puts in a slug |
| Step     | `send-the-receipt`        | its displayed name, or `key` when it has one              |

- **An event and a workflow are named by their file**, as a node is (ADR 0068): the displayed text
  can change at any time. A project has one extension of a given name at most (ADR 0051), so the prefix is
  enough. The install is refused if the project already has an event or a workflow of that name.
- **A step has no file.** Its key is made from its displayed name, which is a plain string in the
  code. To change the text later, the author keeps the key beside it:

  ```ts
  await step("Email the receipt", () => sendReceipt(input.orderId), {
    key: "send-the-receipt",
    attempts: 3,
  });
  ```

  `check` compares each workflow with the last version published. When a key is gone and another
  has come in its place, it says so and gives the `key` to paste. An author who does not listen puts no
  run in danger: the change is then a breaking one, and the old code is kept (below).

- `build` refuses a step whose name is not a plain string, and two different names that make one
  key. The same step met again in a loop is numbered by the engine, as today (`send-the-receipt#2`).

### Two hook points, and what the plan says

`workflow.events@1` takes the new operation `event`, and `workflow.definitions@1` takes `workflow`. The
kind `nestjs` declares both. An application without the workflow engine does not have them: the
preview says the engine is missing.

```json
{ "op": "event", "file": "src/payment-received.event.ts", "label": "Payment received" }
{ "op": "workflow", "file": "src/thank-customer.workflow.ts", "label": "Thank the customer",
  "on": "payment-received" }
```

- A scheduled one has `every` and `timezone` in place of `on`. The preview can then say what starts by itself
  before anything is installed, and the manifest lists both in `permissions.events` and
  `permissions.workflows`.
- `*.event.ts` leaves the `workflow` operation, and `*.function.ts` with it: a function is free code.
- `engines` must name the first version of the tool that has these points.

### How they reach the engine

The tool writes them in `src/extensions.ts` of the application, the file it owns whole:

- **One module per extension**, named after it, holds its workflows, each made into a class with the
  `@Workflow` of the application, and its events, given to `WorkflowsModule.forFeature`. The engine
  finds them there as it finds those of the project.
- **`app.module.ts` and the engine do not change**, in new projects or existing ones:
  `ExtensionsModule.forRoot(EXTENSIONS, …)` receives them in the list it has already.
- What binds them is an entry of its own of the runtime, `./workflow`, copied only where the engine is
  (ADR 0096).
- **One constant per event** is exported for the code of the project:
  `import { stripePaymentReceivedEvent } from "#src/extensions"`. A workflow of the project starts on it as
  on its own events (`event: stripePaymentReceivedEvent.name`, `input: stripePaymentReceivedEvent.schema`),
  or waits for it. The element index reads the event in the package of the extension, as it does a node,
  so the event is among the triggers in the editor, under the name of its extension.

`emit`, `on` and the constant all find the name of an event from the object the author exported. An
extension uses only its own events in this version. Those of another extension come with `public.ts`
(#1857), by the same means. It never names an event of the project, which it cannot know.

### What a handler is given

- **`emit`** in a step, or in a node called by a step, is recorded with that step. In a workflow outside
  of a step, it is done once. Anywhere else (a route), it returns once the event is
  recorded in Postgres, and throws if it could not be: the route then answers an error, and a caller
  such as Stripe calls again. It is not in one transaction with what the route wrote before, so an
  author sends the event last and accepts that it may be sent twice.
- **`step`** gives its function `idempotencyKey` and `attempt`, to pass to the service called.
- **`db`** in a workflow works inside a step only. Outside, it throws: that code runs again at each
  resume, and would write again.
- **`every`** is a closed list, typed: `"5 minutes"` (a divisor of 60), `"hour"`, `"day at 8:00"`,
  `"monday at 8:00"`, `"month on 1 at 8:00"`. It becomes the cron expression of ADR 0077. `timezone` is `UTC`
  when left out, and the preview shows it.

### Updating: a run ends with the code it started with

The rule of ADR 0022 holds, and **the tool sets the version, not the author**. The project is the
right place to decide: it may skip versions of the extension, and may have edited its files.

1. At an update, the tool compares each workflow of the branch with the new one, by the rules it has
   already (`compareVersions`): a step removed, moved or changed, a wait changed, a condition changed.
2. A compatible change, a displayed text included, keeps the version: the runs under way go on.
3. Otherwise the version goes up by one, and the old code stays in
   `packages/<key>/kept/thank-customer.v1/`: the workflow and the files of the package it
   imports, but its tables and events, which stay shared. New runs take the new code.
4. When the tool cannot follow the code (`step` handed to another function), any change to the workflow
   or to a file it imports counts as breaking.
5. The same comparison is made when a person edits the file in the project.

The lock file keeps, for each workflow, its version and the versions kept, and `src/extensions.ts`
gives them to the engine. It is `version: 5` when it has an event or a workflow, so that an older tool
refuses it rather than dropping them.

**The shape of an event** is a contract with the workflows of the project. An optional field may be
added. A field removed, renamed, of another type, or a new required one asks for a new major version,
which `check` requires, and the preview of the update names the workflows of the project that start on it.

### Removing

- The preview names the files of the project that use its events, as it does for its nodes: they no longer
  type check without it.
- Its runs that are not over become "blocked: version missing", as for any code that goes (ADR 0022).
  Nothing is deleted.
- **The lock keeps the version numbers** of its workflows, beside its kept tables. The engine only ever
  raises the current version in the database: an extension added again at version 1 would have its new
  runs created at version 2, with no code to run them. The same release added again takes the same
  numbers, and the blocked runs go on; another release takes the next ones.

### Several applications

An extension installed on two applications of a project has one workflow, which both can run, as two
processes of one application do. An event gives it one run, since a run is unique per emission and
workflow. A schedule must give one too: the key of an occurrence is made of the workflow and its time,
the same in both. A test will hold it.

## Rejected

- **A key written on every step**, `step("send-the-receipt", "Send the receipt", …)`: it changes the
  approved writing, for a case that most steps never meet.
- **The place of a step as its key**: adding a step above would give each one the result of another.
- **A file that records the keys**, written by `build`: it cannot tell a text that changed from a step
  replaced by another, and has to ask the author anyway.
- **The version written by the author**: forgotten once, it replays new code over old runs, and
  a mail or a payment may go twice.
- **Keeping only the old workflow file**, as for the workflows of a project: the functions it imports
  belong to a third party, and change with it in the same update.
- **An engine inside the SDK**: two journals, two screens, and guarantees to prove twice.
- **A list of its own given to `forRoot`**: every existing project would need its `app.module.ts` edited.

## Consequences

- Published extensions are untouched: none has an `event` or a `workflow` operation.
- `settings` are read again when a run resumes: a run may see a setting change between two steps.
- The content of an event is kept in the database for the duration of ADR 0085, personal data
  included. The guide for authors says to send an id rather than a whole record.
- Kept code takes room in the project until its runs are over. Removing it is suggested, never done
  alone, as ADR 0022 says.
- Not included: `waitFor` in an extension, a schedule the person changes after the install, starting
  on an event of another extension (#1857), running a workflow in `testExtension` (#1858).

## Steps

Each is a pull request, once #1851 and #1852 are in `dev`:

1. **Events**: the point, `emit` in routes and nodes, the constants, the triggers of the editor.
2. **Workflows**: `on` and `every`, the keys of the steps, the preview (mockup first for its new lines).
   Tested in a generated project whose process is killed during a step and during a sleep.
3. **Updates and removals**: versions, kept code, `check` against the last version published. Until this step
   is merged, `check` refuses to publish an extension that has a workflow.

## Decision diagram

Shown to the owner on 26 December 2026, not approved yet. No code before it is.

```mermaid
flowchart TB
  classDef removed fill:#fde2e1,stroke:#c0392b,color:#1f2328
  classDef added fill:#dcf5e3,stroke:#1a7f37,color:#1f2328
  classDef same fill:#f3f4f6,stroke:#8c959f,color:#1f2328
  subgraph before["BEFORE"]
    direction LR
    b1["Stripe extension"]:::same -->|"routes, nodes, tables"| b2["The application"]:::same
    b1 -->|"event or workflow"| b3["Install refused"]:::removed
  end
  subgraph after["AFTER"]
    direction LR
    a1["Stripe extension"]:::same -->|"routes, nodes, tables"| a2["The application"]:::same
    a1 -->|"event<br/>Payment received"| a3["Among the triggers<br/>of the project"]:::added --> a2
    a1 -->|"workflow<br/>Thank the customer"| a4["In the same engine as<br/>the workflows of the project"]:::added --> a2
  end
  before ~~~ after
  style before fill:#ffffff,stroke:#8c959f
  style after fill:#ffffff,stroke:#8c959f
```

```mermaid
flowchart TB
  classDef auto fill:#ddf4ff,stroke:#0969da,color:#1f2328
  classDef you fill:#fff1c2,stroke:#9a6700,color:#1f2328
  classDef stop fill:#fde2e1,stroke:#c0392b,color:#1f2328
  subgraph run["WHILE THE APPLICATION RUNS"]
    direction LR
    r1["Stripe calls the route of the extension"]:::auto --> r2{"Is the event<br/>recorded?"}:::auto
    r2 -->|"no"| r3["The route answers an error:<br/>Stripe calls again"]:::stop
    r2 -->|"yes"| r4["The workflows on it start:<br/>the extension's and the project's"]:::auto
    r4 --> r5["Step Send the receipt,<br/>then a wait of 7 days"]:::auto
    r5 -->|"the application restarts"| r6["The workflow goes on from there,<br/>no finished step done again"]:::auto
  end
  subgraph update["WHEN THE EXTENSION IS UPDATED"]
    direction LR
    u1["The person updates it"]:::you --> u2{"Did the steps<br/>change?"}:::auto
    u2 -->|"no, or only the<br/>text displayed"| u3["The runs under way go on"]:::auto
    u2 -->|"yes"| u4["The old code is kept for them,<br/>new runs take the new code"]:::auto
  end
  run ~~~ update
  style run fill:#ffffff,stroke:#8c959f
  style update fill:#ffffff,stroke:#8c959f
```
