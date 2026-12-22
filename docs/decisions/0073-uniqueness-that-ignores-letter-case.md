# 0073. A uniqueness that ignores letter case is an index over lower()

Date: 22 December 2026. Status: accepted.

## Context

A generated API accepted `contact@…` and `Contact@…` as two values of a unique column, and nothing
in the editor could forbid it (test of the generated apps outside the tool, #1173). The owner
approved a box « Ignore letter case » under « Unique » for text columns.

## Decision

The table says it with `uniqueIndex("<table>_<column>_lower_unique").on(sql`lower(${table.column})`)`
in its third argument, in place of `.unique()`. The editor reads this form back as the column's own
uniqueness; over several columns, `lower()` is written on the text ones only.

- **Not `citext`.** It is an extension to create in every database before the first migration, a
  custom type for Drizzle, and it changes what every comparison of the column means.
- **Not a nondeterministic collation.** Drizzle writes none, and `LIKE` refuses such a column before
  Postgres 18.
- **The value is stored as typed.** Only the uniqueness compares it in lowercase: nothing lowers it
  on write.

A query that looks a row up by this column still compares it exactly, and an insert that updates
(`onConflictDoUpdate`) cannot take it as its key: Postgres only matches the expression of the index.
