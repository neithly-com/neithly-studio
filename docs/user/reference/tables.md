# Tables

A table is a Drizzle table in `packages/db/src/tables/<name>.table.ts`, listed in `packages/db/src/schema.ts`.

![The tables of a project on the Database page](../images/en/tables-database.webp)

## What the tool adds

| You write               | Effect                                                            | Import from |
| ----------------------- | ----------------------------------------------------------------- | ----------- |
| `privateColumn(text())` | The console hides the column by default. The API still returns it | `@repo/db`  |
| `seed(db)` in `seed.ts` | The sample data of the project, written by a reset                | `@repo/db`  |
| `ROLES` in `roles.ts`   | The roles a signed-in user may have                               | `@repo/db`  |

## The table of users

`auth_users` comes with the first route for a signed-in user.

| Column      | Holds                                 |
| ----------- | ------------------------------------- |
| `id`        | The id the sign-in module gives       |
| `provider`  | The module that recognised the person |
| `name`      | The name to show                      |
| `role`      | One of `ROLES`, or nothing            |
| `blocked`   | A blocked person is refused           |
| `createdAt` | Their first call                      |

To shut someone out, block them: a deleted row comes back at their next call.
