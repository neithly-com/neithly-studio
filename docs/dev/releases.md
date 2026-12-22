# Releases

| Branch    | What it receives                                             |
| --------- | ------------------------------------------------------------ |
| `dev`     | Every pull request, rebased                                  |
| `staging` | A promotion of `dev`, made as soon as the checklist is green |
| `main`    | A promotion of `staging`, decided by the owner               |

A promotion is a pull request between two of these branches. It contains no change of its own.

The rules of the repository (Settings > Rules, [ADR 0063](../decisions/0063-required-review-and-protected-branches.md))
refuse a forced push to `staging` and `main`, and their deletion. `staging` moves forward by a push of
`dev`, a fast-forward. `main` refuses any direct push: its promotion is merged on GitHub, with "Create a
merge commit" (a squash or a rebase would rewrite the commits, and the next promotion would show them
all again).

## Before a promotion

The release agent goes through this list before each promotion. To `staging`, it promotes as soon
as every point holds; to `main`, it reports and waits for the owner. Anything red stops both.

1. CI is green on the commit to promote.
2. `pnpm turbo run e2e` passes; `check-project` too if `packages/generator` (its engine included)
   changed since the last one.
3. List the migrations it brings, and say which ones touch existing rows.
4. Say what changes for existing projects: a new `ADMIN_REVISION`, code of the tool to update.

## The release

Merging a promotion into `main` makes a release by itself (`.github/workflows/release.yml`): a tag
named by the day (`v2026.12.19`, then `v2026.12.19.2`), a GitHub Release whose notes list the
features, fixes, performance and documentation commits it brings, and the same section on top of
[CHANGELOG.md](../../CHANGELOG.md). A promotion carries no commit of its own, so the changelog is
committed to `dev` and reaches `main` with the next promotion. The subject of each commit is a line of the
notes: write it for the people who use the tool.

## The image

The root `Dockerfile` makes one image that holds Caddy, the API, the execution server, PostgreSQL
and Valkey. `apps/supervisor` starts them, and everything that must be kept is in `/data`.

```bash
docker build -t nocode .
docker run --rm -p 127.0.0.1:8080:80 -v nocode-try:/data nocode
```

`.github/workflows/image.yml` publishes it at `ghcr.io/neithly-com/nocode-platform` (ADR 0040): each
release at its tag and at `latest` (called by `release.yml`), each push to `staging` and `dev` at
the name of the branch. The build gets `TOOL_VERSION`, `TOOL_COMMIT` and `TOOL_CHANNEL`, which the API
compares with GitHub to tell a newer version. An image built by hand has none.

The first time, make the package public in its settings at GitHub.

## Migrations

The API applies the pending migrations when it starts, and there is no way back: make a copy of the
database before each update, as the [installation guide](../user/installation.md#update) says. A new
major version of PostgreSQL does not read the data of the one before: dump, then restore on a new
volume.

## Dependencies

All versions are in the catalog of `pnpm-workspace.yaml`. Renovate proposes the updates, at least a
day after their release. Drizzle stays on its `rc` channel until 1.0.
