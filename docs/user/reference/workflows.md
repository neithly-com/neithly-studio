# Workflows

What the tool adds to write a workflow. `packages/workflow/README.md`, in your project, explains how each part behaves.

## Declaring

| You write                                | It declares                                    | Import from                         |
| ---------------------------------------- | ---------------------------------------------- | ----------------------------------- |
| `@Workflow({ slug, trigger, input })`    | A workflow, as a class listed in its module    | `#src/workflows/workflow.decorator` |
| `defineWorkflow({ slug, trigger, run })` | The same, as a function                        | `@repo/workflow`                    |
| `@WorkflowFunction({ slug })`            | A function: steps that several workflows share | `@repo/workflow`                    |
| `defineEvent(name, schema)`              | An event and the shape of its content          | `@repo/workflow`                    |

## Settings of `@Workflow`

| Setting             | Effect                                                      | By default |
| ------------------- | ----------------------------------------------------------- | ---------- |
| `slug`              | The name of the workflow in the project, unique             | required   |
| `trigger`           | `http`, `event` (`event`), `cron` (`schedule`, `timezone`)  | required   |
| `input`             | The Zod schema of what a run receives                       | required   |
| `name`              | What the console shows                                      | the slug   |
| `version`           | Raise it when a change would break the runs in progress     | 1          |
| `rollbackOnFailure` | A failed run undoes what its steps did                      | `true`     |
| `oneAtATime`        | `true`, or an input field (`"order.id"`): one run at a time | `false`    |
| `maxSteps`          | The most steps of one run                                   | 10 000     |
| `maxEventChain`     | The longest chain of runs started by one another            | 20         |

## In a workflow

| You call                                  | Effect                                                          |
| ----------------------------------------- | --------------------------------------------------------------- |
| `@Step(settings)`                         | The method is a step: recorded, and not done again on a replay  |
| `step(key, fn, settings)`                 | A small step written in place                                   |
| `sleep(duration, { key })`                | Pauses the run                                                  |
| `waitFor(event, { match, timeout, key })` | Waits for an event; `null` after the timeout                    |
| `emit(event, content)`                    | Emits an event                                                  |
| `launch(slug, input)`                     | Starts another workflow and goes on                             |
| `group(name, fn)`                         | Names a block; `rollback` inside it undoes only its steps       |
| `transaction(name, fn)`                   | Its steps write together, or not at all                         |
| `lock(scope, value)`                      | In a transaction: waits for its turn on a value                 |
| `rollback({ scope })`                     | In a `catch`: undoes the steps of the block, or of the run      |
| `stepInfo()`                              | In a step: `idempotencyKey` and `attempt`                       |
| `stepAwareDb(db)`                         | The database that writes in the transaction of the current step |
| `masked(value)`                           | The value with its secrets hidden, as the journal shows it      |
| `httpRequest(request)`                    | An HTTP call of a step (`@repo/workflow/runtime`)               |

A duration is written `300ms`, `5s`, `10m`, `2h` or `7d`.

## Settings of a step

| Setting         | Effect                                                         | By default                |
| --------------- | -------------------------------------------------------------- | ------------------------- |
| `attempts`      | How many times the step is tried                               | 1                         |
| `backoff`       | The delay before the second attempt, doubled after             | 1 s                       |
| `transactional` | The step and its record commit together                        | `false`                   |
| `onFailure`     | `{ action: "skip", value }` goes on with `value`               | the error goes up         |
| `undo`          | The method that undoes the step (`@Step` only)                 | nothing to undo           |
| `key`           | The key of the step in the journal                             | the name of the method    |
| `input`         | What the journal shows of its arguments; `false` shows nothing | arguments, secrets hidden |

![A transactional step in the Code view](../images/en/workflows-step-code.webp)

## Errors

| Error                 | When                                                     |
| --------------------- | -------------------------------------------------------- |
| `WorkflowError`       | You throw it to refuse a request: a status and a message |
| `StepFailedError`     | A step failed after its attempts                         |
| `StepLimitReached`    | The error of a run stopped past its step limit           |
| `WorkflowUnavailable` | The workflow takes no new run: cut in the console        |
