# 0085. Finished runs are deleted after 90 days

Date: 23 December 2026. Status: accepted, approved by the owner, built.

## Context

A generated app kept its runs, their steps and its events for ever. Their inputs and outputs are what
the app received and gave: names, emails, telephone numbers. The GDPR asks for a limited duration
(article 5.1.e), and the licence and personal data audit of 23 December flagged it.

## Decision

The engine deletes, every hour in its catch-up role, what has been over for `retentionDays`: finished
runs with their steps, events, problems of route calls. 90 days by default, `0` keeps everything. A
generated API reads it from `RUN_RETENTION_DAYS`. A run that is not over is never deleted, nor an
event sent since the oldest of them started, or since a failed run still kept (it can be retried). Three partial indexes keep the deletion from reading
whole tables once per row.

It holds for the projects made before too, as soon as their code of the tool is updated: nothing was
published yet, so they are trials.

```mermaid
flowchart LR
  subgraph Before
    a[A workflow runs] --> b[It ends] --> c[Kept for ever]
  end
  subgraph After
    d[A workflow runs] --> e[It ends] --> f[Kept 90 days] --> g[Deleted for good]
  end
```

## Rejected

- **New projects only**: the older ones would keep everything without anyone knowing.
- **Masking the values and keeping the runs**: a value may be anywhere in an input or an output.

## Consequences

- The statistics of the console go no further back than the duration.
- A run older than the duration can no longer be retried or relaunched.
- An idempotency key whose run is deleted can start a new run.
- While an old run is not over, the events sent since it started stay.
- Apps that share a database purge all of it: the shortest duration holds.
- An existing project gets the indexes with the next migration of its database.
