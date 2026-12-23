# 0060. Idempotency keys on the routes of workflows

Date: 21 December 2026. Status: accepted, built in part (the key on routes and in the engine are built; the key sent by a generated front waits for the front apps, #931). ADR 0069 scopes a key by the signed-in user. Replaces the « one at a time » setting of ADR 0031 as the
answer to doubled requests (the setting stays for the projects that use it, see Consequences).

## Context

A workflow started by a route is run in the request (`runSync`, nothing recorded). Two requests with
the same data run twice: a double click, a client or a network that retries a request whose answer
was lost, or two people on the same screen. Each run reads the old state, so each does what the other
did: two invoices, two e-mails, a counter that is wrong. ADR 0031 asks the author to choose « one at
a time », for the whole workflow or by a field of its input. That is a choice an author should not
have to make, and the whole-workflow form makes unrelated users wait for each other.

The industry answer is two tools that go together. An **idempotency key** (Stripe, most payment
APIs, the IETF draft `Idempotency-Key` header) makes a _repeated request_ harmless: the same key
gives the first answer back and starts nothing. A **conditional write** (« set done where status is
still in progress », optimistic version column) makes _two different requests_ on the same row
harmless: the second finds the row changed and does nothing. The key covers the double click and the
retry; it cannot cover two people with two keys.

The durable engine already has half of the first tool: `engine.trigger(slug, input, { idempotencyKey })`
stores the key on the run (`wf.runs.idempotency_key`, unique) and returns the existing run. A route
workflow run in the request has no run row, so it has nothing to hold a key.

## Decision

1. **Header.** A route that starts a workflow accepts `Idempotency-Key: <1 to 255 printable
   characters>`. It is optional for the API (a client without one behaves as today) and declared in
   the OpenAPI of the route, so that the generated client sees it. A key is scoped by workflow slug and by
   sender (a hash of the credentials the request carries: `Authorization`, `x-api-key`, cookies): the
   same key on two workflows, or from two senders, is two keys, and one sender never learns that
   another used a key.
2. **Store.** A table `wf.idempotency_keys`, owned by the engine package of the generated project:
   `(slug, scope, key)` primary key, `request_hash` (sha-256 of the encoded input), `state`
   (`running` | `done`), `holder`, `until` (the lease of a running call), `response` (jsonb: the
   output as the engine encodes it, or the refusal's status and message), `created_at`,
   `expires_at` (indexed, for the cleanup). It
   is written by the same `Store` that writes runs, with one `insert … on conflict (slug, scope, key) do update … where` that
   only takes a key that is expired, or running with its lease over, so two requests racing for one
   key have exactly one winner, decided by Postgres.
3. **Life.** A key is kept 24 hours (as Stripe does). The engine's background loop deletes the
   expired ones. A key of a durable workflow (`trigger`, events) keeps living on its run, as now.
4. **Same key, same request, finished.** The stored status and body are answered again, with the
   header `Idempotent-Replayed: true`. No step runs.
5. **Same key, same request, still running.** The second request waits for the first for up to 10
   seconds, then answers its result. After that it answers `409 Conflict`.
   It never starts a second run. A `running` key whose process died is taken over once its lease is
   over: half the lease of the engine, 15 seconds by default (the request is not recorded, so
   nothing else can finish it), unless a transaction block of the call committed (point 10). The
   409 carries no `Retry-After` for now: the engine does not set
   headers.
6. **Same key, different input.** `422` with a message that says the key was used for another
   request. Never a silent replay of another answer.
7. **What is stored.** A result and a refusal the workflow decided (a `WorkflowError`, 4xx) are
   stored: asking again would give the same. An unexpected failure (a bug, the database down, a 5xx),
   and a refusal that says « not now » (408, 425, 429, and the 409 of a request that waited too long
   for its turn), release the key, so a retry can run. This is the Stripe rule. A replay gives back
   the output decoded: a date stays a date.
8. **The client sends it by itself (not built yet: #931, with the front apps).** The generated front's client adds the header to every mutation
   of a route that declares it. The key is made when the user _starts_ an intent and kept until it
   settles, so that two clicks share it: it is held per (route, input) for the duration of the call
   and a few seconds after its answer, and the button is disabled while the call runs. Network
   retries of the client reuse the same key. Other clients (curl, another service) send their own.
9. **Two people.** The key does not cover them, a conditional write does. The workflow writes
   with a plain Drizzle `update … where` that carries the state it was read in, and `returning` tells
   whether a row changed (the README shows it). No helper on the engine's handle: it would only wrap
   what Drizzle already does, and the engine would then need to know every table. The Problems panel
   keeps its read-then-write warning, but it now points to the conditional write, in plain words:
   « If this workflow is started twice at the same time, both can change the same row. Update the row
   only if it is still as it was read. » It is not shown once the write is conditional.

10. **A call cut in the middle** (23 December 2026). Taken in a write of its own, the key said
    nothing of what the call had written: run again after its lease, it wrote twice. The key is now
    marked `committed` in the transaction of each `transaction` block of the call, which checks that
    the call still holds it. Cut before the commit, nothing is kept and the call runs again; a call
    that lost its key cannot commit. Cut (or failed) after it, the key is never taken again: its
    requests get a 409 that says the data was written and the answer lost. Rejected: taking the key
    in one transaction around the whole call, which would hold a connection through its HTTP calls
    and make a second request wait on a lock instead of being told. A lone transactional step is
    not marked: the steps after it would never run. Without a block, the risk of a double write
    remains, and the README and the guide say so. No migration: `state` is a text column.

## Consequences

- `oneAtATime` stays in the engine and in the code of projects that already use it: their runs in
  flight depend on it. The console stops offering it for a new workflow and the Problems panel stops
  recommending it once 9 is built. It is removed from the engine in a later version, with a
  migration note, when no supported project uses it.
- A new workflow no longer asks the author to choose anything about concurrency. The two failures it
  can still have, a retry and two people, have an answer built in (4 to 8) and one the author writes
  once per write (9).
- Cost: one insert per request that carries a key, and a table that grows by the traffic of 24 hours.
- Limit: a key protects against _repeats_, not against two real requests that carry two keys and
  touch the same row. Only 9 does, which is why it is part of the same decision.
- Migration note: a project made before takes the table with its own `db:generate` and migration after it updates the engine. Until then a request with a key fails at the claim and each catch-up pass logs a warning from the cleanup of expired keys.
- Scope of a key: the sender is the hash of the credential headers (`authorization`, `x-api-key`, `cookie`). A rotating cookie changes the scope, so a browser retry after a rotation runs again; scoping by the identity of the app, when it has one, is decided in ADR 0069. Requests with no credentials share one scope, which is fine because keys are random.
- Data model: one table in the generated project (additive, no existing rows). API contract: an
  optional header on the routes that start a workflow, three new answers (replay header, 409, 422).

## Tasks (one pull request each, under one feature)

1. Engine: the table, the `Store` methods, `runSync(workflow, input, { idempotencyKey })`, the
   cleanup, with the eight conditions of the test plan (concurrency first).
2. Generated API: the header on the routes that start a workflow, in the OpenAPI.
3. Generated front: the client sends the key (kept per intent, disabled button). Left to #931, with the front apps.
4. Conditional write (plain Drizzle, no helper), and the new text of the warning.
5. Console: stop offering « One at a time » for new workflows; guide and test plan.

## Limits of a run (23 December 2026)

Decided with the owner after a loop without end (9 000 steps in 45 seconds) and an event starting
its own workflow (4 258 runs in 2 minutes): 10 000 steps per run and 20 events in a chain, both set
per workflow (`maxSteps`, `maxEventChain`). The step limit stops the replay as a pause does, so that
no `catch` of the workflow can loop on it, then fails the run. The length of a chain is read from the
runs and emissions already recorded, so no migration; `launch` records no parent and is not counted: a
workflow that launches itself is not limited (#1348).
