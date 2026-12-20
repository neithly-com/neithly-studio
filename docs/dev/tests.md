# Tests

| Kind                  | Where                                            | Needs                         |
| --------------------- | ------------------------------------------------ | ----------------------------- |
| Units                 | `*.test.ts` beside the code                      | Nothing                       |
| API, engine, executor | `apps/api`, `apps/executor`                      | `pnpm infra:up` (or `:local`) |
| Console               | `apps/web`, in Chromium, the API replaced by MSW | Playwright's Chromium         |
| End to end            | `apps/e2e`, in Chromium, WebKit and Firefox      | `pnpm infra:up`, a build      |
| Generated project     | `check-project`                                  | Docker, several minutes       |
| Linux only            | `pnpm test:linux`                                | `pnpm infra:up`               |

Without Docker (a cloud session, a machine without it), `pnpm infra:local` starts the same Postgres and
Valkey from binaries, on the same ports, with the same roles and databases: Postgres of the version of
`docker/postgres/Dockerfile`, fetched once from npm into `.infra/` unless it is on the `PATH`, and
`valkey-server` or `redis-server` from the `PATH`. It needs `psql` the first time, to make the roles.
`pnpm infra:local down` stops them; their data stays in `.infra/` until it is deleted. Then migrate the
database of the tests: `pnpm --filter @repo/db db:migrate:test`.

Tests use a database of their own, the one of dev with `_test`. Never run the e2e tests and the API
tests at the same time: they share it.

One file, or one test:

```bash
pnpm --filter @repo/web exec vitest run src/editor.test.tsx -t "commits"
pnpm --filter @repo/e2e exec playwright test layout.spec.ts --project desktop
```

## In the CI

`.github/workflows/ci.yml` runs `pnpm check` split in jobs, in parallel:

- `ci`: the format, then lint, typecheck, test and build of every workspace but the tests of the
  console;
- `web-tests`: the tests of the console, in three parts (`--shard`);
- `e2e`: the end-to-end tests, in six parts; `bootstrap` and `images`: a fresh clone and the image;
- `gate`: waits for all of the above and fails if one failed or was cancelled (a skipped one is
  fine). It is the check the merge queue of `dev` requires: requiring `ci` alone let a pull request
  through while the other jobs were still running or red.

In the merge queue of `dev`, only `ci` and `web-tests` run: `e2e`, `bootstrap` and `images` already ran
on the pull request, and repeating them for every entry saturated the runners.

Each job keeps the cache of turbo (`.turbo/cache`) between the runs of a pull request, and starts a
new pull request from that of `dev`: a task whose inputs did not change replays its logs instead of
running. Before it is saved, the cache keeps only what the job used (`scripts/turbo-cache.ts`).

A first job, `changes` (`scripts/ci-changes.ts`), asks turbo which tasks the pull request affects:
`web-tests` and `e2e` run only when they can see the change, `bootstrap` and `images` whenever
something other than documentation changes. A change of the CI, of `package.json`, of the catalog
or of the lockfile runs everything. On `dev`, only `ci` and `web-tests` run, to fill the cache;
on `main`, everything runs.

## The test plan

[The plan](../test-plan/README.md) lists each use case under eight conditions: nominal, bounds, invalid
input, dependency down, interruption, concurrency, environment, security. Each row names the test
that covers it, and a test checks that every test file is cited. One row holds one idea, in a
sentence or two: the details stay in the tests.

## Rules

- A fix starts with the test that fails without it. Check that it does fail.
- Test what a person sees or what a caller receives, not how the code is written.
- A test waits for a state, never for a time.
- Do not weaken a test to make it pass. If the expected behaviour changes, say so in the pull
  request.

## When one fails

- **In CI only**: `pnpm test:linux` first. File modes, process groups and symbolic links differ.
- **Only with the others**: something is shared, often the database or the storage of the browser.
- **After a dependency was added**: delete `apps/web/node_modules/.vite/vitest`.
- **The editor e2e under load**: run the file alone before you look for a cause.
