# 0074. Refused and failed calls of the workflows run in the request

Date: 22 December 2026. Status: accepted, built. Completes ADR 0049 (the counter of those calls) and
ADR 0016 (the engine).

## Context

Four applications built with the tool were tested from outside. Their consoles said « 0 failures »
above charts that showed 15 to 74 of them: the tiles count the runs, and a workflow run in the
request makes none (ADR 0049). The charts counted a wrong password (401) as a failure, like a crash
(500). And why a call did not succeed could not be found from its workflow.

## Decision

The owner approved the two additions below, with the mockup of the screens, on 22 December 2026.

```mermaid
flowchart LR
  call["Call of a route"] --> counts["wf.sync_counts (exists)<br/>completed, failed, + refused"]
  counts --> admin["Admin API"] --> console["Console"]
  bad["Refused or failed call"] --> failures["wf.sync_failures (new table)<br/>workflow, date, status, message, trace id<br/>last 20 of each workflow"]
  failures --> admin
```

- **A refusal is not a failure.** The engine tells them apart by the status the call answers: 4xx is
  refused, anything else that throws is failed. The status is that of a `WorkflowError` or of an
  `HttpException` of Nest, or the one the API gives a refusal of Postgres (class 22 values, 23001, 23505, 23503, 23502, 23514, 40001, 40P01);
  any other error is a 500. `call-problems.ts` holds the rule. A refusal is never in a failure rate.
- **`wf.sync_counts.refused`**, 0 by default. The rows written before keep their refusals in `failed`:
  nothing says which were which.
- **`wf.sync_failures`** keeps, for the last 20 refused or failed calls of each workflow, the slug, the
  time, the status, the message and the trace id. The engine trims it as it writes.
- **No personal data on purpose.** The input of the call is never kept. For a failed query, the message
  is what Postgres said, never that of Drizzle, which holds the statement and its values; the value
  that a data error of Postgres quotes (class 22) is taken out. A message the code of the workflow
  writes is kept as it is, cut at 500 characters: it is what the caller read, or what the log holds.
- **Best effort.** As the counter, a cause that cannot be written is logged and never changes the
  answer of the call.
- **Admin API, revision 25, feature `calls`.** `GET /admin/v1/calls` gives the calls of the last 24
  hours by workflow, `GET /admin/v1/calls/problems?workflow=` the kept ones, and `stats/runs` a series
  `refused`. The platform adds the calls to the `recent` figures of the health of an environment, beside
  the runs. An application of an older revision is asked for none of it, and shows what it showed.

## Rejected

- **A run per call.** It gives the cause and much more, but writes the input, and several rows, for
  every request: what running in the request avoids (ADR 0016).
- **Reading the causes in the log.** The tool keeps the last lines of one process only: a busy hour or a
  restart loses them.
- **Telling refusals from failures in the console.** The counter holds no status: only the engine sees
  the error.

## Consequences

- A migration that adds a column with a default and a table; nothing is changed or deleted. An existing
  project gets it with « Update the code of the tool ».
- One more statement for a call that does not succeed, none for one that does.
- Refusals never push a failure out (revised the same day, issue 1210): past 20 rows, the oldest
  refusals go first, and a failure goes only for a newer one. A workflow with 20 failures or more
  keeps 19 of them and its latest refusal.
- A request answered before its workflow starts (a key missing, a body the schema refuses, no turn)
  counts as a call of the workflow of its route (revised the same day, issue 1210, approved by the
  owner): a middleware reads the answer of a route whose workflow did not start, and takes its status
  and `message`. A caller without the key can therefore write to these two tables, two statements a
  request; the failures are kept all the same.
- The routes of the modules (extensions) are not workflows, and are in Monitoring and the logs only.
