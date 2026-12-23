# {{APP_NAME}}

An API of the project, in NestJS. Its workflows, functions and events are TypeScript files known by
their suffix (`.workflow.ts`, `.function.ts`, `.event.ts`), in the modules of `src/` that provide
them; the tables are in `packages/db`. The APIs of the project share the database, and each one runs
its own workflows.

To start it, after `pnpm bootstrap` (see the README of the project):

```bash
pnpm turbo run dev --filter={{APP_NAME}}
```

It listens on the `PORT` of its `.env`. As it starts, it applies the pending migrations, then starts
the workflow engine. `/health` checks Postgres and Valkey; `/docs` shows its OpenAPI documentation (in production, to the admin key alone: `API_DOCS=on` opens it to anyone),
which `pnpm turbo run openapi --filter={{APP_NAME}}` writes to `openapi.json`.

`/admin/v1` is the admin API Neithly Studio reads, behind the key `ADMIN_API_KEY` of the `.env`:
its routes are described in `/docs`, under "admin".

A request it cannot serve says why: 400, 409, 422, or 503 when the database is away or too busy.
A body with a field its schema does not have is refused, unless the schema is a `z.looseObject`.
