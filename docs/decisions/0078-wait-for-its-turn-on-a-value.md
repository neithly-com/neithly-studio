# 0078. Waiting for its turn on a value, in a transaction

Date: 22 December 2026. Status: accepted and built (the engine primitive, the Transaction-block part, the warning and its
one-click fix). Completes ADR 0060, whose idempotency key does not cover this case, and ADR 0062 (the Transaction
block, where the lock lives).

## Context

Twenty to forty requests sent together to `reserve-item` of the demo project (points 65 and 71 of
`apps-demo/materiel-association/retours.md`) booked one item twice for the same dates, and
`join-waitlist` added the same member twice. Each request reads « free », decides, then writes,
while the others do the same.

- An idempotency key (ADR 0060) makes a _repeated_ request harmless. Here the requests are different
  ones from different people, each with a key of its own: the key cannot see them.
- A unique constraint says « one row per item », which is false for a booking (an item is booked
  many times, at other dates). The editor used to advise it for a range check; that advice is gone
  (#1261).
- « One at a time » (ADR 0031) serialises runs, by a field or for the whole workflow. For a whole
  workflow it makes two people on two items wait for each other, which the owner refuses; by field
  it is one more setting per workflow, and ADR 0060 meant to take that choice away from authors.

## Decision

```mermaid
sequenceDiagram
    participant A as Request A (item 1)
    participant B as Request B (item 1)
    participant C as Request C (item 2)
    participant DB as Postgres
    A->>DB: begin, lock("items", 1)
    B->>DB: begin, lock("items", 1)
    C->>DB: begin, lock("items", 2)
    Note over B: waits, polling
    Note over C: takes its lock at once
    A->>DB: read bookings, none, insert, commit
    Note over A,DB: the lock is let go at the commit
    B->>DB: lock taken, read bookings, finds A's, refuses
```

1. **A primitive `lock(scope, value)`**, imported from `@repo/workflow`, called in a `transaction`
   block. It waits for its turn on the pair, then holds it until the block commits or rolls back.
   Requests on another value do not wait. It is a step of the block, so a replay of a block that
   committed does not take it again.
2. **How.** A transaction-level advisory lock on a hash of `scope:value`
   (`pg_try_advisory_xact_lock`), asked again every 15 ms. A polled try, not a blocking
   `pg_advisory_xact_lock`: `lock_timeout` is a setting of the whole transaction, and would stay
   for the rest of the block. The lock needs no row: the first booking of an item has nothing to
   lock with `select … for update`, and a row lock would also hold up unrelated writes to that row.
3. **`scope`** says what the value is of (`items`, `members`) and is shared by every workflow that
   locks that kind of value: `reserve-item` and `cancel-reservation` exclude each other for one item.
   It is a name the author writes, with a default in the editor.
4. **Waiting too long.** After 10 seconds the request is answered `409`, as a `WorkflowBusy`, a
   refusal that says « not now »: an idempotency key does not keep it (ADR 0060, point 7), the
   caller can try again.
5. **Outside a transaction** the lock would be let go at once: the engine refuses it at run time,
   the reader reports it (`lock-outside-transaction`), and the editor does not offer the part there.
6. **In the editor:** a part « Wait for its turn » (a name, a value), offered in the Transaction
   block and shown with a padlock. The warning of a request workflow that reads, decides, then
   writes now names it, stops once the workflow has one, and offers « Make the second one wait »: the
   parts of `run` from the first to the one that writes go in a Transaction block that starts by
   waiting on the field of the input that is a column of the table written (`wrap` with a `lock`).
   When two texts of the input are columns of the table (a student and a course), none is offered:
   a lock on the wrong one lets both requests through while the button says it protects them.
   No new setting of the workflow.
7. **« One at a time » stays** for the projects that use it (ADR 0060), and is not offered in new
   ones.

## Rejected

- **An exclusion constraint on a range of dates** in the table form: it guards every writer
  (imports, other workflows), but it only says « no overlap », needs the `btree_gist` extension and
  a migration written by hand, and is a new feature of the table form. Left for a later lot if
  wanted, as a net under the lock (#1297 keeps the list of what is left).
- **`select … for update` on a parent row**: needs that row to exist, and blocks other writes to it.
- **A blocking `pg_advisory_xact_lock` with a `lock_timeout`**: the timeout is a setting of the
  transaction and would apply to the statements after it.

## Consequences

- A request that waits holds a database connection while it does. With a pool of 10 and more than 10
  requests on one value, the others of the application queue for a connection until the lock is
  let go or the 10 seconds end. The 409 bounds it. A value that is contended by very many requests
  is a sign for a queue, not for a lock.
- The lock protects against the workflows that take it. A write from elsewhere (an import, a hand
  written query) is not stopped; only a constraint would.
- No data model change; the engine package of the generated project gains `lock`. The API contract
  gains no route: a request that waits too long answers the existing 409.
- Tasks: 1 the engine; 2 the part in the reader and the writer, the menu, the drawer and the
  warning; 3 the one-click « Protect by … » on the warning. All in one pull request.
