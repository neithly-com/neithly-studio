# 0043. The environment variables an environment lacks

Date: 20 December 2026. Status: accepted (#571). Follows ADR 0019 (the variables are declared in the
code, their values live at the host).

## Context

ADR 0019 says the tool knows the names of the variables of an environment, never their values, and
that the admin API "will be able to say which ones are missing". The backlog item ID-11 asked for
more, "set, hidden, applied on deploy". The maintainer decided on 20 December 2026: **the tool
lists only the missing variables of each environment, and holds no value.** ADR 0019 stands.

A missing variable is found late today: the API refuses to start, or a feature fails the first time
it needs the variable.

## Decision

- **The code declares, the host provides.** An application expects the variables of its
  `apps/<slug>/.env.example` that have a value there (`DATABASE_URL=postgres://…`), and those of its
  modules and routes (see the consequences). A line with no other reason and no
  value (`ADMIN_API_KEY=`) is optional, as the file of the template already says. A comment or a
  line that is no `NAME=value` is skipped.
- **The admin API of an application tells which of a list of names it has no value for**, revision
  21, feature `variables`: `GET /admin/v1/variables?names=A,B,C` answers `{ "missing": ["B"] }`. A
  variable that is unset or empty is missing. The names asked are the only ones looked at, and only
  the missing ones are answered: **never a value, and never a name that was not asked**, so the
  route cannot be used to list what else the process holds. At most 200 names at a time.
- **The tool asks, with the names of the code of the branch the environment runs** (`dev` for Dev),
  and `GET /projects/{id}/environments/{id}/variables` answers, for each API, `checked` with what is
  missing, or why it could not say: no branch, an API of an older revision (`outdated`), an
  environment that does not answer (the states of ADR 0022). Never "nothing missing" for a read
  that failed.
- **The console says it on the dashboard of the environment**, in a section that exists only when
  something is missing: the names, never a value, and the reminder that they are set where the
  environment is hosted.
- **The reading is shared** (`declaredVariables`, `checkVariables` of `@repo/environment-reader`),
  so that the command line (`nocode check --env`, #560) says the same thing.

## Consequences

- The contract moves to revision 21. A project made before it answers `outdated` until its code is
  updated with **Update the code of the tool**.
- A variable that has a default in the code and a value in `.env.example` (`PORT=3000`,
  `LOG_LEVEL=info`) is reported when the environment does not set it. The way to avoid it is the
  one the file already has: write it with no value.
- A variable declared in no `.env.example`, by no module and by no route is not seen.
- Added on 22 December 2026 (test of the demo apps): the file alone missed what blocks an
  application, since a secret has an empty line, and asked for a default a module wrote there. The
  tool now also reads `nocode.extensions.json` (the secrets of the modules and their variables with
  an empty line are expected; those whose line still holds the default the lock records are not) and the controllers of the
  application (`API_KEY` is expected once a route asks the key).
- Rejected: storing the values in the tool, hidden, and applying them at deploy (the original wording
  of the item). The tool does not deploy Staging and Production (ADR 0019), and a store of secrets
  would make the tool the most valuable target of the installation. Rejected too: an admin route
  that lists the names of the variables a process holds, which says more than the tool needs.
