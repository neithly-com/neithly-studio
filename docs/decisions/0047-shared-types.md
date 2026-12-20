# 0047. The shared types

Date: 20 December 2026. Status: accepted on 20 December 2026. The document, its validation and its generated schema built (#572); the editor follows.
Completes section 3 of `docs/nocode/design.md`.

## Context

An address, a price or a customer is the same shape in the input of a route of one app, in the
payload of an event another app receives, and in a second route. Each document repeated its fields,
so changing one meant changing them all.

## Decision

- **A document of its own**: `types/<id>.json`, with a `module`, a `label` and `fields`, the fields
  of an input or a payload (same vocabulary, `fields.ts`). The folder may be missing: a project
  written before it has none.
- **A document uses it by name**: `uses: ["address"]` on a workflow, a route or an event. The fields
  of each type join the `input` (the `payload` of an event) before anything else reads them, so
  the checks, the generator and the editor see ordinary fields and need no change.
- **A field named twice is refused** (`duplicate_field`), by two types or by a type and the
  document: whichever won, the other would be lost silently. A name that is no type is refused
  (`unknown_type`). Two types with one id are refused, as two documents are.
- **The generated code repeats the fields** where they are used, as it does for any input.
- **A type is also written as a Zod schema and a type** (`types/<id>.type.ts`, `<id>Schema` and its
  inferred type), for code written by hand. It lives in the module of its app; when workflows or
  events of several apps use it, in the package of its module, as events and blocks do.

## Left for the next pieces

- The editor of types in the console, and "Use a type" in the editor of an input.
- A field that is itself a type (a nested object): fields are flat today, so a type is a group of
  fields, not a value.

## Rejected

- A `ref` field type: it would need nested values in every consumer of `Field` (generator, editor,
  expressions) for what a flat group of fields already gives.
