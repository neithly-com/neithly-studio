# 0059. Launching a workflow directly

Date: 21 December 2026. Status: accepted (ST-13, built with `launch`). Replaces the point of ADR
0019 that says « start without waiting » amounts to emitting an event (its « call of a workflow »
item, and « Starting a workflow from the add menu »).

## Context

A workflow could only start another by emitting the event the other starts on. The « Launch a
workflow » node of the add menu did exactly that, so it was offered only for a workflow an event of
the application starts, and it was written `emit(event, {})`: the node looked like an emission and
its target was an event. A workflow started by a route, by hand or on a schedule could not be
launched at all, and the node vanished from the menu of a project with no such workflow.

The owner asked for a block of its own: the workflow calls another workflow directly, the one it
calls can be changed, and the inputs it asks are shown as for a function.

## Decision

- The engine gets a primitive, `launch(slug, input)` (`ctx.launch` inside the engine). It starts a
  run of the workflow `slug`, whatever starts that workflow otherwise, and goes on without waiting
  for its end. Its input is checked against the schema of the workflow before anything starts, so a
  bad input fails the run that launches it.
- It is journaled as a step of its own, under the key `launch:<slug>#<rank>`, and the run it starts
  carries the idempotency key `<run id>:<key>`: a replay after a crash between the two writes finds
  the run already started instead of starting a second one.
- A workflow run in a request (`runSync`, the route workflows) can launch too: it waits for nothing,
  so the run it starts is only created, due at once, and the catch-up task wakes it within a
  second.
- A transactional step cannot launch: the run would outlive a rollback of the step. It emits an
  event, which commits with it. (The reader already refuses an engine primitive inside a `@Step`
  method; this covers a step written in place.)
- The index reads `launch("slug", { … })` as an outline node of its own (`launch`), and the
  workflow lists the slugs it launches (`launches`). The writer adds the node, changes the slug it
  names, and edits the fields of the input as it does for an emission's payload.
- The add menu offers every other workflow of the application, except one that leads back to the
  workflow being edited, by what it launches or by the events it emits, at any depth.
- The drawer shows the workflow as a select and the input as fields, those the launched workflow's
  schema asks (the schema of its event, else its own `input`).

## Set aside

- **Emitting its event from the node (the previous behavior):** it reaches only workflows an event
  starts, and starts every other workflow that waits on that event too.
- **Waiting for the end of the launched run:** `launch` is « launch without waiting » (ADR 0019).
  Waiting for a result needs a run that reports to its parent, a larger change left for later.
- **Importing the class of the workflow instead of its slug:** a workflow of another module would
  need its import and its injection; the slug is what the engine knows, and what the admin API
  shows.

## Consequences

- A launched run is a run of its own: a failure of it does not fail the run that launched it.
- The run page shows the launch as an ordinary row of the journal.
- A workflow written before this change keeps working: the old node was an emission, and still reads
  as one.
