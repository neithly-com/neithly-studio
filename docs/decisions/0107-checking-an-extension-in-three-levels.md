# 0107. Checking an extension in three levels

Date: 26 December 2026. Status: accepted (no new system: it reuses 0105 and 0106). Builds on 0105 and 0106; `extension publish` (#1862) will run it.

## Context

`extension check` only read the files of an extension. An extension can pass that and still not build in a project, or fail its own tests.

## Decision

- **Level 1, the files**: what `check` already did.
- **Level 2, the build**: the extension is installed in a witness project (the test project of 0105, in `neithly-studio-check/<key>/check-project` of the temporary folder (not under the hidden folder of `dev`: its `.gitignore` makes lint find no file there), with the database of 0106 when it has tables), then `pnpm turbo run lint typecheck build` runs on the packages of the extension (and of those it requires) and on the application, not on the rest of the starter, whose own defects the author cannot fix; for tables, the migration is generated (the witness database already made the tables, which proves they apply).
- **Level 3, the tests**: `pnpm run test` in the folder of the extension, when its `package.json` has a `test` script.
- A level that fails stops the next ones. Each problem found in the output of tsc or oxlint is told as `src/file.ts:12 …` with what to do. `--level` runs one level.
- Reuses `startDev` (0105/0106) instead of a second way to install: the witness project is the test project under another name.
