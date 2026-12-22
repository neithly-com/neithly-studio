# 0070. The editor installs a branch when it opens it

Date: 22 December 2026. Status: accepted, built (C14 of the 22 December feedback on the three demo
applications).

## Context

TypeScript, in the editor, is the project's own `tsc --lsp` (ADR 0019). It needs the packages of the
project, so it refused to start on a branch until the checks had installed it: no completion, no
types, a status bar that said « start the checks ». The owner found that a branch should be usable
as soon as it is opened.

The installed packages are big: about 540 MB in the pnpm store of a generated project the first
time, and about 17 MB for each branch after it (the folders are hard links into the store). Half of
the 540 MB is the tooling of the checks (turbo, rspack, drizzle-kit, oxlint, with their Linux
binaries), which the project's own checks need anyway.

## Decision

- **The language server of a branch that has no dependencies installs it.** The executor starts an
  `install` job (the checkout and `pnpm install`, nothing else), the same install the checks make:
  the project's own user, its own store, the same limits, one job of a project at a time. The
  editor is told by the closes 4410 (installing) and 4411 (install failed), and connects again when
  no job of the branch runs.
- **Never in a loop.** No second install over a job of the branch that is queued or running; none
  over an install that failed on this commit, until the person presses « Réessayer » (`install=retry`);
  none for a project that has been installed and has no TypeScript.
- **Never for a reader.** The editor asks with `install=1` on the address; the API drops it for a
  reader (and for a read-only API key), who only looks.
- **A store per project stays.** Each branch costs its folder (~17 MB); the first install of a
  project costs its store (~540 MB).
- **Cleanup.** The dependencies of a branch nobody used for `INACTIVE_BRANCH_DAYS` (14; 0 keeps
  them) are removed once a day, then `pnpm store prune` gives back the packages no folder of the
  project holds: a project whose branches are all inactive goes from ~540 MB to ~6 MB, and its
  branches are installed again, in seconds, when they are opened. The store is also pruned when a
  branch is deleted.

## Rejected

- **A TypeScript inside the executor, for every branch.** It does not know the packages of the
  project (zod, drizzle, `@repo/*`), so no field of `input.` and no table; and it is a second
  version of TypeScript beside the project's (ADR 0019 chose the project's own, and 7.0 and 7.1
  already differ in how the binary is found).
- **One pnpm store for all the projects.** Measured with pnpm's global virtual store: the first
  project 558 MB, the next one +0 MB of store and +3 MB of `node_modules`, in 0.4 s. But the store
  must then be writable by every project's user, so a project could change a package that another
  runs; read-only, filled by another account, pnpm cannot open it (it writes in its index
  database) and Linux refuses the hard links to files of another account (`protected_hardlinks`).
  Isolation between projects comes first, so it is not done. Reflinks would give the same
  saving without sharing a file, but need a file system that has them (not ext4); to be looked at
  if the volume of the tool is XFS or btrfs.
- **A shared store that is read-only for the projects ("symlinks only").** Tried: a store account
  installs with `--ignore-scripts --ignore-pnpmfile` and the global virtual store, and the project
  users only read it. Technically it works: an unprivileged account ran `tsc` 7.1, oxlint, turbo,
  vitest and rspack from it, and could not write the store, the packages or the root
  `node_modules` links. But it needs `verify-deps-before-run=false`, the `node_modules` of each
  sub-package owned by the project's user (jiti and vite write caches there), and above all pnpm
  then runs as the store account on files the project controls: a project's `.npmrc` with
  `modules-dir=/other/path` made it write outside the project's folder, and its registry, auth,
  `cafile` and `pnpm-workspace.yaml` are read the same way. A safe version needs a trusted
  installer (a scratch copy of the manifests and the lockfile with our own `.npmrc`) used by every
  job, on an experimental pnpm feature. It would be its own feature, with its own diagram.

## Dependencies that change

TypeScript starts from the root of the branch, so it is there while a package added to a manifest
since the last install is not (the first table of a project gives `packages/db` its drizzle). The
editor compares the commit of its last install with the head: a manifest or the lockfile that
differs installs again, once, before TypeScript starts.

## Measured

On a generated project (the boutique fixture), install as a project's user with its own store:

- The first install is 537 MB of store: build and check tooling is about 270 MB of it (drizzle-kit
  85, turbo 66, the rspack binding 48, the native TypeScript 30, drizzle-orm 29, TypeScript 6 24,
  rolldown 24, tsgolint 22, oxfmt 18, oxlint 17, es-toolkit 15 MB).
- Each other branch of the same project adds 17 MB (hard links into the store).
- `pnpm install --prod` is 225 MB but leaves out TypeScript and the `@types`: the editor needs them.
- Removing every `node_modules` then `pnpm store prune`: 537 MB goes back to 6 MB, which is what
  the sweep and a deleted branch do.

## Consequences

- The console shows « Installation de la branche en cours… » and the failure in the status bar of
  the editor (the owner approved the mockup on 22 December 2026).
- A project costs its store as soon as an editor opens one of its branches, not only after the
  first checks.
