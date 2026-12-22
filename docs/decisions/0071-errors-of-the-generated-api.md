# 0071. A generated API replays a conflict and refuses an unknown field

Date: 22 December 2026. Status: accepted.

## Context

Four demo applications tested outside the tool answered 500 where the caller was at fault or
where waiting a moment was enough: a deadlock between two requests was never tried again (11
failures out of 16 entries made at once), a database that was down answered 500, and a mistyped
field of a body was dropped behind a 201, its value lost.

## Decision

- The engine runs again a transaction Postgres refused because of another one (`40P01`, `40001`):
  a transactional step or a transaction block, in a request as in a run, five times at most. It is
  rolled back whole, so nothing of it is made twice in the database. It is **not** run again once
  it sent an HTTP request, which Node publishes on `diagnostics_channel`: that effect is not rolled
  back.
- A body with a field its schema does not have is refused with a 400. One pipe of the app does it,
  for every route, those written by hand included; `z.looseObject` opts out. A query string stays
  lenient: tools add parameters of their own to it.
- A database that cannot be reached answers 503, as does a conflict that outlasted its replays.

## Rejected

- Running again the whole workflow of a request: its steps outside a transaction have committed.
- Running again any transaction, and asking that it holds no external call: nothing would say so
  to whoever breaks the rule, and the call would be made twice.
- `z.strictObject` in each generated route: the routes written in the editor or by hand would
  stay lenient.

## Limits

- A call over another protocol than HTTP (SMTP, a socket) is not seen: it must stay out of a
  transaction.
- Projects made before keep their code and their `app.module.ts`.
