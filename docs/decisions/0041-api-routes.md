# 0041. API routes made of actions

Date: 20 December 2026. Status: accepted on 20 December 2026, not built (issues #556 and #557).
Settles the two points left open in section 11 of `docs/nocode/design.md`.

## Context

A simple `GET` or `PATCH` should not need a workflow to carry it. Section 11 of the design says what
a route is made of (method, path, parameters, query, body, response, actions) and leaves two points
open: who can call it, and which answers it gives by itself.

## Decision

- **Who can call a route.** Each API application has one key. A route is either protected by it, sent
  in the `x-api-key` header, or marked public. A protected route answers 401 without the right key; a
  public route needs none. New routes are protected: opening one is a choice.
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
- Public by default: a forgotten route would be open.

## Consequences

Built in pieces, each with its tests and guide: the format and its validation in the definition, the
controller and the guard in the generator, the editor in the console. The OpenAPI of the API says
which routes are protected.
