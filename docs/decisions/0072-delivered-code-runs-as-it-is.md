# 0072. The code of a project runs as it is delivered

Date: 22 December 2026. Status: accepted, built (T11 to T16 of the tests of the demo applications
outside the tool).

## Context

Taken out of the tool, a generated project did not build its image (no `pnpm-lock.yaml`), failed its
own `format:check` on what the editor and the API had written, and offered no command for its sample
data. In the tool, its tests failed for want of a database.

## Decision

- **The lockfile is written when the project is made**, by the job that already writes it after a
  commit that changes a manifest, before the first migration. A project made before gets it with its
  next commit: the API reads whether the branch of a pnpm project has one.
- **A commit of drafts is formatted** with the project's own `.oxfmtrc.json`, as the files of the
  extensions already were. A file the formatter refuses is committed as written. The migrations and
  the lockfile are left as they are.
- **The tests get bases of their own**, made for each run and removed after it: an empty database
  whose name ends in `_test`, its owner and a role that only reads, and a Valkey user. They are made
  where Dev's are (`DEV_DATABASE_URL`, `DEV_VALKEY_URL`); without them the tests run as before. The
  Valkey user also reaches the keys under `tests-` and lists keys, as the queue tests of the
  generated projects do: those keys hold test jobs only.

## Rejected

- **A format check among the checks of the tool.** It would turn the branch red for what the tool
  can fix itself.
- **The database of Dev for the tests.** They empty every table.
- **A lockfile shipped by the generator.** It depends on the applications, the pieces and the
  extensions of each project.
