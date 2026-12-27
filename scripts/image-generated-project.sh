#!/bin/sh
# Tries the shared package store (ADR 0095) inside the built image with a project the generator
# writes: a store user fills it from the project's lockfile (no script, no pnpmfile), project users
# link from a view of their own, and the first one typechecks, builds and runs the tests that need
# no database. Then the way back (an older image installs with the project's own store) and the
# disk used at 1, 2 and 10 projects, against a project that has its own store. The flags are those
# of apps/executor/src/packages/shared-store.ts: keep them together.
# Usage: image-generated-project.sh <folder of a generated project, with its lockfile>
set -eu

case "$(pnpm --version)" in 12.*) ;; *) echo "pnpm 12 is needed: its store is v11" >&2; exit 1 ;; esac
project=${1:?the folder of a generated project}
test -f "$project/pnpm-lock.yaml"

root=$(mktemp -d "${TRY_DIR:-/data}/generated-try.XXXXXX")
trap 'rm -rf "$root"; for u in $(seq 1 10); do userdel -f "genp$u" 2>/dev/null || true; done; userdel -f genstore 2>/dev/null || true' EXIT
chmod 755 "$root"

useradd --system --user-group --no-create-home --shell /usr/sbin/nologin genstore
for u in $(seq 1 10); do useradd --system --user-group --no-create-home --shell /usr/sbin/nologin "genp$u"; done

store="$root/store/packages"
mkdir -p "$store/v11" "$root/store/scratch"
chown genstore:genstore "$root/store" "$store" "$store/v11" "$root/store/scratch"
chmod 755 "$root/store" "$store" "$store/v11" "$root/store/scratch"

# What the tool copies into the scratch folder: the manifests, the lockfile and the workspace file.
scratch="$root/store/scratch/one"
mkdir "$scratch"
(cd "$project" && cp pnpm-lock.yaml pnpm-workspace.yaml package.json "$scratch/")
(cd "$project" && find apps packages tooling -name package.json -not -path '*/node_modules/*' | while read -r file; do
  mkdir -p "$scratch/$(dirname "$file")"
  cp "$file" "$scratch/$file"
done)
chown -R genstore:genstore "$scratch"
setpriv --reuid=genstore --regid=genstore --clear-groups sh -c "cd '$scratch' && HOME='$root/store' pnpm install --frozen-lockfile --ignore-scripts --ignore-pnpmfile --config.enableGlobalVirtualStore=true --store-dir '$store' >/dev/null"
rm -rf "$scratch"
echo "store filled: $(du -sm "$root/store" | cut -f1)MB"

link_project() {
  n=$1
  home="$root/p$n"
  mkdir -p "$home"
  cp -a "$project" "$home/work"
  rm -rf "$home/work/node_modules" "$home/work"/*/*/node_modules
  chown -R "genp$n:genp$n" "$home"
  chmod 750 "$home"
  setpriv --reuid="genp$n" --regid="genp$n" --clear-groups sh -c "
    set -e
    mkdir -p '$home/.store-view/v11/projects'
    cp '$store/v11/index.db' '$home/.store-view/v11/index.db'
    ln -s '$store/v11/files' '$home/.store-view/v11/files'
    ln -s '$store/v11/links' '$home/.store-view/v11/links'
    cd '$home/work'
    HOME='$home' pnpm install --frozen-lockfile --ignore-scripts --offline --config.enableGlobalVirtualStore=true --config.minimumReleaseAge=0 --store-dir '$home/.store-view' >/dev/null
    for target in links files; do
      if touch \"$store/v11/\$target/planted\" 2>/dev/null; then echo \"the project wrote the store (\$target)\" >&2; exit 1; fi
    done
  "
}

as_project() {
  n=$1
  shift
  setpriv --reuid="genp$n" --regid="genp$n" --clear-groups sh -c "cd '$root/p$n/work' && HOME='$root/p$n' CI=true pnpm_config_verify_deps_before_run=false $*"
}

report() {
  echo "projects=$1 store=$(du -sm "$root/store" | cut -f1)MB projects-total=$(du -sm "$root"/p* 2>/dev/null | awk '{s+=$1} END {print s+0}')MB"
}

for n in $(seq 1 10); do
  link_project "$n"
  case "$n" in 1 | 2 | 10) report "$n" ;; esac
done

echo "== project 1, from the store: typecheck, build, tests without a database"
# The executor runs every command of a project that has a view with pnpm's check before a script
# off (workspaces.service.ts, runPnpm): without it each run reinstalls with the project's own store.
link="$root/p1/work/apps/api/node_modules/@nestjs/common"
before=$(readlink "$link")
case "$before" in *.store-view*) ;; *) echo "the link does not go through the view: $before" >&2; exit 1 ;; esac
as_project 1 "pnpm -r --workspace-concurrency=2 run typecheck"
as_project 1 "pnpm --filter ./apps/api run build"
as_project 1 "pnpm --filter @repo/env run test"
as_project 1 "pnpm --filter @repo/logger run test"
# drizzle-kit asks for pg without declaring it (ADR 0095): it must get as far as the database, which
# is not there, with the hook the executor loads (hoisted-packages.ts).
migrated=$(as_project 1 "NODE_OPTIONS=--import=/app/executor/dist/hoisted-packages-hook.js DATABASE_URL=postgres://a:b@127.0.0.1:1/x pnpm --filter @repo/db run db:migrate:test" 2>&1 || true)
case "$migrated" in *ECONNREFUSED*) ;; *) echo "drizzle-kit did not reach the database: $migrated" >&2; exit 1 ;; esac
test "$before" = "$(readlink "$link")" || { echo "a command reinstalled the project" >&2; exit 1; }
test ! -e "$root/p1/.pnpm-store" || { echo "a command fetched into the project's own store" >&2; exit 1; }
report "10, after the commands of project 1"

echo "== the way back: the project's own store installs over the links of the view, as an older image does"
as_project 1 "pnpm install --frozen-lockfile --ignore-scripts --store-dir '$root/p1/.pnpm-store' >/dev/null"
as_project 1 "pnpm -r --workspace-concurrency=2 run typecheck"
echo "project 1 with its own store: $(du -sm "$root/p1" | cut -f1)MB (the others hold only links)"
