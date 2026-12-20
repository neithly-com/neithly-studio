# 0045. The routes made of actions

Date: 20 December 2026. Status: accepted on 20 December 2026. The document and its validation built (#556); the generator and the editor follow.
Completes ADR 0041 and section 11 of `docs/nocode/design.md`.

## Context

A simple `GET` or `PATCH` should not need a workflow. ADR 0041 settled who can call a route and
what it answers by itself, and left its document open.

## Decision

- **A document of its own**: `routes/<id>.json`, with a `module`, a `method`, a `path` (checked as
  the path of an HTTP workflow), an `access` (`key` or `public`, ADR 0041), an `input` (the fields
  the path, the query and the body bring), its `actions` and its `response`. The project written
  before routes existed has none: the folder may be missing.
- **The actions are steps**, in the format of the steps of a workflow, so that the editor, the
  checks and the generator have one language to know. The ones a request can do: Read (`db.get`),
  Insert (`db.insert`), Update (`db.update`), HTTP call (`http.request`), Code (`code`), a block
  (`custom`), If/Else (`if`), Refuse (`fail`), and an optional Transaction (`transaction`). A route
  is not durable, so nothing in it waits, loops, emits, rolls back or tries, and no action retries,
  skips or undoes.
- **Checked as a workflow of one HTTP trigger** (`routeAsWorkflow`), with the paths of the route
  (`actions.0.table`). Two routes, or a route and a workflow, on one path of one app are refused.
- **The word "route" stays.** A route shares its ids with the workflows, since the generator writes it as one.

## Left for the next pieces

- Delete, Call a function and Run a workflow are not actions yet: Delete needs a new step in the
  engine, and the calls wait for the functions of the design (step 10). They come with their own
  decisions.
- The generator writes a route as the HTTP workflow it reads as, until it writes the controller
  method of the design. A request then leaves a run in the engine, which ADR 0027 says a route
  should not: lifted when the generator writes the controller method itself.
- One file `<id>.route.ts` per route, with the controller method.
- The editor of routes in the console.

## Rejected

- A second language of actions apart from the steps: two formats to keep equal, for the same
  operations.
