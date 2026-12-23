# 0082. A run and a chain of events have a limit

Date: 23 December 2026. Status: accepted, built.

## Context

Nothing stopped a workflow that never ended. A loop whose condition stayed true did 9 000 steps in
45 seconds, and a workflow that emitted the event that starts it made 4 258 runs in 2 minutes; only
cancelling or disabling it stopped them.

## Decision

```mermaid
flowchart LR
  S["A step of a run"] --> M{"10 000 done?"}
  M -- no --> G["It runs"]
  M -- yes --> F["The run fails, its undo run"]
  E["An emission or a launch that would start a run"] --> C{"20 of them led here?"}
  C -- no --> R["It goes on"]
  C -- yes --> X["It fails, the run names the chain"]
```

The owner approved both limits, and that a workflow can set its own (`maxSteps`, `maxEventChain` in
`@Workflow`).

- The step limit stops the replay as a pause does, so that no `catch` of the workflow can loop on
  it, then fails the run. In a transaction block, the
  block is rejected from outside its code, so that it rolls back.
- The length of a chain is read from the runs and emissions already recorded: no migration. An
  emission records the run it comes from; a run started by `launch` says its parent in its
  idempotency key, `<slug>:<parent run>:<step>.launch:…`, which is what makes a replay start it
  once. Changing the form of that key stops the count.

## Consequences

- A project that did more than this in one run now fails there, and has to set its own limit.
- What a run wrote before its limit stays written, but for the transaction block it was in.
- A loop with no step in it at all is not stopped: nothing of the engine runs in it.
- Not built: the settings of these limits in the console.
