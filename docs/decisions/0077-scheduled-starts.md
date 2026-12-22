# 0077. Workflows started on a schedule

Date: 22 December 2026. Status: accepted, approved by the owner; the engine is built, the screens of
the console follow (#1271). Lifts the « cron » left out by ADR 0016.

## Context

A workflow could say `trigger: { type: "cron" }`, but not when, and nothing in the engine of a
generated app started it: the run never happened, without a word. The users aimed at first are
developers: what the code says must be what happens.

## Decision

1. **In the code.** `trigger: { type: "cron", schedule, timezone }`: a cron expression of five
   fields, and the time zone it is read in (`UTC` when left out). `schedule` stays optional in the
   type: an app written before it still compiles, and its workflow still starts only by hand, which
   the worker now says in its log.
2. **Kept by BullMQ.** The worker registers one job scheduler per scheduled workflow (the current
   version) in the queue `wf-schedule-<app>`, removes those the code no longer has, and checks this
   again every 30 s, so that a Valkey emptied or away at the start gets them back. A scheduler that
   has not changed is not written again: writing it drops the occurrence that waits, the one missed
   while no process ran included.
3. **One occurrence, one run.** A worker that takes an occurrence calls `engine.trigger` with the id
   of the job as idempotency key, so a job taken twice gives one run. The run is a durable run like
   any other: recorded in Postgres, resumed, retried, shown in the console.
4. **Behaviour.** A start that fails is tried 11 times over about a quarter of an hour, then
   dropped. A schedule BullMQ cannot read removes the former one. Times missed while nothing ran give one run, not one each. A run does not wait for
   the one before (`oneAtATime` still can). A disabled workflow starts nothing. The input is `{}`:
   the engine refuses a scheduled workflow whose input does not accept it.
5. **Admin API.** The trigger of a scheduled version gains `schedule` and `timezone`.

## Options set aside

- **A table of the next times in Postgres**, read by the loop of the engine. It would survive the
  loss of Valkey without the periodic check, but it is a scheduler to write and to test ourselves,
  where BullMQ, already there, has one.

## Consequences

- During a rolling deploy, the old and the new instances may write each other's schedules until the
  old one stops; the last one alive wins at its next check. An occurrence due in that window may be
  lost.
- A project made before gets this with the engine of a newer version of the tool.
- An expression BullMQ cannot read is only found when the worker registers it: a warning in the log,
  not a failed start. The console writes expressions it has read.
