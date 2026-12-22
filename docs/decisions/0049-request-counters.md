# 0049. A counter for the workflows run in the request

Date: 20 December 2026. Status: accepted (#540), completed by ADR 0070, which counts the refusals
apart and keeps the cause of the last calls that did not succeed. Follows ADR 0016 (the engine) and ADR 0026 (the
statistics).

## Context

A workflow run in the request (`engine.runSync`) writes nothing in `wf`: no run, no step. The
statistics of the admin API read `wf.runs`, so the Workflows page had no chart for it, only the
words « in the request ».

## Decision

- Each call that ends adds one to a row of `wf.sync_counts`, by slug and by 5 minutes (the finest
  bucket of the statistics): `completed` or `failed`. One upsert, after the call; a counter that
  cannot be written is logged and never fails the call.
- `stats/runs` adds those rows to the runs of the same slug, bucket by bucket. The answer keeps its
  shape. Revision 22, feature `stats.requests`, tells a client that it does.
- The console draws the bars of such a workflow from revision 22, with « 7 calls · 1 failure · in
  the request ». Nothing links to runs it does not have.
- The migration only adds a table. Nothing is deleted.

## Consequences

- No input, output or duration is kept: a call is counted, not recorded.
- One row per slug per 5 minutes, about 288 a day for a busy workflow. No pruning yet; the table is
  the size of a day of statistics per workflow.
