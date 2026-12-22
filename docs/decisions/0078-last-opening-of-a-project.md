# 0078. The last opening of a project

Date: 22 December 2026. Status: accepted, approved by the owner with its diagram and the mockup of
the cards (#483).

## Context

The card of a project said when the viewer had last opened it, from what their browser kept. With
accounts (ADR 0039), the feedback asked it to say who opened it too, which no browser knows.

## Decision

The project keeps its last opening, `opened_at` and `opened_by`. Each page of a project says it
(`POST /projects/:projectId/opened`, a reader too), and the list of the projects gives it, with the
name of the account.

```mermaid
flowchart LR
  subgraph Before
    a[A person opens a project] --> b[Their browser keeps the date] --> c[Their own card says when]
  end
  subgraph After
    d[A person opens a project] --> e[(projects: opened_at, opened_by)] --> f[Every card says when and by whom]
  end
```

- Only the last one is kept: no history of who came.
- A removed account leaves the date with no name (`on delete set null`).
- An API key does not count: a script would be named in place of a person.
- The browser still keeps its own dates, for what orders by the viewer's visits (the project menu
  of the sidebar).

## Options set aside

- **A table of the openings, one row per person and project.** It would order each person's projects
  across their devices, which nothing asked, and keeps a trail of who came.

## Consequences

Those who reach a project see the name of the last of them who opened it.
