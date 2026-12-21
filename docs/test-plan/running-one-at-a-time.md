## Running one at a time

The setting `oneAtATime` (ADR 0031). Its engine tests run in a generated project, with `check-project`.

| Cond. | Expected                                                                                                                                                                                         | Status and test                                                                                                                                |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| N     | The turn of a run is the value of a field, or the whole workflow. Runs of one value go one after the other, in the order of their creation, pauses included; those of another value do not wait. | covered: `generator/base/packages/workflow/src/robustness/23-one-at-a-time.test.ts`, `generator/base/apps/api/src/workflows/workflows.test.ts` |
| N     | The setting is not offered for a workflow that does not use it; one that already has it keeps the choice, and an engine that does not know it says what brings it.                               | covered: `web/src/one-at-a-time.test.tsx`                                                                                                      |
| N     | The admin API (revision 18) and the page of a run say whose turn it waits for.                                                                                                                   | covered: `generator/base/packages/workflow/src/admin.test.ts`, `web/lib/runs/runs.test.ts`, `web/src/run.test.tsx`                             |
| N     | An HTTP workflow that reads a table, decides, then writes it is reported with the setting that fixes it; the editor offers the fields and writes the setting.                                    | covered: `element-index/one-at-a-time.test.ts`, `element-index/edit-workflow.test.ts`, `web/src/one-at-a-time.test.tsx`                        |
| B     | Inputs without the field share a queue. A request whose turn does not come in time gets 409, and lets the next one pass.                                                                         | covered: `generator/base/packages/workflow/src/robustness/23-one-at-a-time.test.ts`                                                            |
| B     | No warning when the runs already go one by one, when the decision does not depend on the row, for a unique column, or for a workflow started by an event.                                        | covered: `element-index/one-at-a-time.test.ts`                                                                                                 |
| I     | A setting that names something that is not a field is reported.                                                                                                                                  | covered: `element-index/one-at-a-time.test.ts`                                                                                                 |
| X     | A dead worker keeps its turn and resumes with it; a cancelled run gives it back once its step is finished; a request that lost its turn stops and undoes what it did.                            | covered: `generator/base/packages/workflow/src/robustness/23-one-at-a-time.test.ts`                                                            |
| C     | Fifteen runs, or twenty requests, for the same value: a single one reserves.                                                                                                                     | covered: `generator/base/packages/workflow/src/robustness/23-one-at-a-time.test.ts`                                                            |
| E     | A durable workflow that became a route waits for its durable runs. A project from before the setting is told to update the code of the tool.                                                     | covered: `generator/base/packages/workflow/src/robustness/23-one-at-a-time.test.ts`, `web/src/one-at-a-time.test.tsx`                          |

## Idempotency keys on the routes of workflows

An `Idempotency-Key` on a workflow run in a request (ADR 0060, task 1: the engine). Its engine tests
run in a generated project, with `check-project`.

| Cond. | Expected                                                                                                                       | Status and test                                                                        |
| ----- | ------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------- |
| N     | A request that repeats a key gets the first answer and starts nothing; without a key, nothing changes.                         | covered: `generator/base/packages/workflow/src/robustness/24-idempotency-keys.test.ts` |
| B     | A key is 1 to 255 printable characters, else 400.                                                                              | covered: `generator/base/packages/workflow/src/robustness/24-idempotency-keys.test.ts` |
| I     | The same key with another input is refused with 422 and runs nothing.                                                          | covered: `generator/base/packages/workflow/src/robustness/24-idempotency-keys.test.ts` |
| X     | A refusal of the workflow (4xx) is kept; a failure frees the key; a key held by a dead process is taken once its time is over. | covered: `generator/base/packages/workflow/src/robustness/24-idempotency-keys.test.ts` |
| C     | Twenty requests with one key, from two processes: one run. A request waits for the call that runs and gives its answer.        | covered: `generator/base/packages/workflow/src/robustness/24-idempotency-keys.test.ts` |
| E     | Expired keys are deleted by the catch-up task, and an expired key is taken again.                                              | covered: `generator/base/packages/workflow/src/robustness/24-idempotency-keys.test.ts` |

### The header on the routes (task 2)

| Cond. | Expected                                                                                                                                                   | Status and test                                                      |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| N     | A route that runs a workflow takes `Idempotency-Key`: a repeat gets the first answer, marked `Idempotent-Replayed: true`; without a key it runs each time. | covered: `generator/base/apps/api/src/workflows/idempotency.test.ts` |
| I     | The same key with other data is a 422, a key that is not valid a 400; a refusal of the workflow is answered again, not run again.                          | covered: `generator/base/apps/api/src/workflows/idempotency.test.ts` |
| E     | The OpenAPI document declares the header, optional, on the route of each workflow and on no other.                                                         | covered: `generator/base/apps/api/src/workflows/idempotency.test.ts` |
