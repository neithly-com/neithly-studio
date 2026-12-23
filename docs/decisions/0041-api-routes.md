# 0041. API routes made of actions

Date: 20 December 2026. Status: accepted on 20 December 2026. Access built (#557); routes made of actions in ADR 0045 (#556).
ADR 0069 adds a third access, a signed-in user.
Settles the two points left open in section 11 of `docs/nocode/design.md`.

## Context

A simple `GET` or `PATCH` should not need a workflow to carry it. Section 11 of the design says what
a route is made of (method, path, parameters, query, body, response, actions) and leaves two points
open: who can call it, and which answers it gives by itself.

## Decision

- **Who can call a route.** Each API application has one key. A route is either protected by it, sent
  in the `x-api-key` header, or marked public. A protected route answers 401 without the right key; a
  public route needs none. A route that says nothing of its access is public, so that documents written before the access existed keep answering; the editor writes `key` for the routes it creates (`@ForKey()` on the method of the controller, #557), unless the maker chooses public. The settings of the workflow change it afterwards, in the controller.
- **The key is the application's, not the route's**: one key to give to a client, not one per route.
  It is not the admin key of ADR 0017, which only the tool uses. Its value is kept as the other
  secrets of an environment are (never shown in clear once entered, never logged).
- **What a route says by itself.** 404 when the row it reads is missing. 400 when its body is
  refused, with the detail of what is wrong (the field and the reason), as the validation of the
  fields already says it.
- **Where it lives.** In the definition (`packages/definition`), as a route of a module; the generator
  writes it as a method of the controller of that module, with its zod validation and its guard.

## Rejected

- A key per route: too many secrets to give out and to rotate, for no gain a protected/public
  choice does not already give.
- Protected when nothing is said: it would break the calls of every existing project. The editor's choice for a new route covers the risk of a forgotten one.

## Consequences

Built in pieces, each with its tests and guide: the format and its validation in the definition, the
controller and the guard in the generator, the editor in the console. The OpenAPI of the API says
which routes are protected.

## Where the key comes from outside production (2026-12-22)

Nothing gave `API_KEY` to Dev or to Local, so every protected route answered 401 there.

- **Dev:** the executor derives it from the admin key of the environment (HMAC), one per
  application, as it does `APPS_SECRET` (ADR 0033). Nothing more is stored (ADR 0019).
- **Local:** `pnpm bootstrap` makes one and keeps it in the `.env`.
- **The test mode** calls a route through the app itself, which adds its own key when the request
  brings none. The key is shown nowhere. A project made before needs **Update the code of the tool**.
- Rejected: showing the Dev key in the console. Dev's ports are reached from the server only, so
  nobody has a use for it yet. It would be a screen to design when Dev routes are opened to others.
