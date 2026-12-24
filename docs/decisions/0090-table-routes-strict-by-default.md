# 0090. The routes the editor writes on a table are strict by default

Date: 24 December 2026. Status: accepted, built.

## Context

The editor writes simple routes on a table (list, read, add, change, delete; the five at once).
They were written as a developer does a first draft: reads open to anyone and returning every
column, writes taking the whole body of the request. A table can hold columns that must not leave
the database (a password hash, marked `privateColumn(…)`), and a key or an owner column that a
request must not choose.

## Decision

- **Access**: a new route is guarded by the key of the API, reads included. Public is a choice, and
  on a table that holds secret columns a confirmed one (a checkbox in the console, `confirmPublic`
  for the tool of the AI).
- **Reading**: a route never gives back a secret column (`select({ … })` and `returning({ … })` list
  the other ones), and a list is not put in the order of a secret column.
- **Writing**: a route accepts a listed set of columns, which leaves out the key and the secret
  columns, and refuses any other field with a 400. A block of a route that adds or changes a row
  takes its columns one by one from the body.
- **One rule for every writer**: the console, the tool of the AI and the blocks of a route give the
  columns of the table, read from the index; a table whose columns are not given is refused, never
  guessed (`packages/element-index/src/route-table.ts`).
- **The database** is asked for as the generated API provides it, `@Inject(DB)`, with `Db` imported as
  a type: without it Nest cannot start the controller.

Routes already written in a project are not rewritten.

```mermaid
flowchart LR
  subgraph Before
    A[request] -->|reads: no guard| B[select every column]
    A -->|writes: key| C[values / set of the whole body]
  end
  subgraph After
    D[request] -->|key, or a confirmed public| E[select the readable columns]
    D -->|key| F[accepted columns only, others refused]
  end
```

## Rejected

- A schema per route built from the types of the columns: more code to write and to read, and the
  database already checks the types. A list of columns and a refusal of strangers closes the hole.
- Guarding only the tables that hold secrets: a table gains a secret column later, and its old routes
  would stay open.

## Consequences

- Steps of a workflow that read a table still read every column (#1622).
- A project's existing routes keep what they say until their owner changes them.
