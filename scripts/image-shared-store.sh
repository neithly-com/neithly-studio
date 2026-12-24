#!/bin/sh
# Tries the shared package store (ADR 0095) inside the built image, as root, with real system users:
# a store user fills it from a lockfile, then N project users link from a view of their own and
# cannot write the store. Prints the disk used at 1, 2 and 10 projects. The flags are those of
# apps/executor/src/packages/shared-store.ts: keep them together.
set -eu

case "$(pnpm --version)" in 12.*) ;; *) echo "pnpm 12 is needed: its store is v11" >&2; exit 1 ;; esac

root=$(mktemp -d "${TRY_DIR:-/data}/shared-store-try.XXXXXX")
trap 'rm -rf "$root"; for u in $(seq 1 10); do userdel -f "tryp$u" 2>/dev/null || true; done; userdel -f trystore 2>/dev/null || true' EXIT
chmod 755 "$root"

useradd --system --user-group --no-create-home --shell /usr/sbin/nologin trystore
for u in $(seq 1 10); do useradd --system --user-group --no-create-home --shell /usr/sbin/nologin "tryp$u"; done

store="$root/store/packages"
mkdir -p "$store/v11" "$root/store/scratch"
chown trystore:trystore "$root/store" "$store" "$store/v11" "$root/store/scratch"
chmod 755 "$root/store" "$store" "$store/v11" "$root/store/scratch"

# One lockfile, made once from the registry: a few packages with dependencies, none with a script.
src="$root/lock"
mkdir "$src"
cat > "$src/package.json" <<'JSON'
{ "name": "try", "private": true, "dependencies": { "zod": "4.1.5", "typescript": "5.9.2", "react": "19.1.1" } }
JSON
(cd "$src" && pnpm install --lockfile-only --ignore-scripts --store-dir "$root/lock-store" >/dev/null)

# The store user installs the lockfile alone, in a folder it owns.
scratch="$root/store/scratch/one"
mkdir "$scratch"
cp "$src/package.json" "$src/pnpm-lock.yaml" "$scratch/"
chown -R trystore:trystore "$scratch"
setpriv --reuid=trystore --regid=trystore --clear-groups sh -c "cd '$scratch' && HOME='$root/store' pnpm install --frozen-lockfile --ignore-scripts --ignore-pnpmfile --config.enableGlobalVirtualStore=true --store-dir '$store' >/dev/null"
rm -rf "$scratch"

link_project() {
  n=$1
  home="$root/p$n"
  mkdir -p "$home/work"
  cp "$src/package.json" "$src/pnpm-lock.yaml" "$home/work/"
  chown -R "tryp$n:tryp$n" "$home"
  chmod 750 "$home"
  setpriv --reuid="tryp$n" --regid="tryp$n" --clear-groups sh -c "
    set -e
    mkdir -p '$home/.store-view/v11/projects'
    cp --update=none '$store/v11/index.db' '$home/.store-view/v11/index.db'
    ln -s '$store/v11/files' '$home/.store-view/v11/files'
    ln -s '$store/v11/links' '$home/.store-view/v11/links'
    cd '$home/work'
    HOME='$home' pnpm install --frozen-lockfile --ignore-scripts --offline --config.enableGlobalVirtualStore=true --config.minimumReleaseAge=0 --store-dir '$home/.store-view' >/dev/null
    node -e \"require('zod')\"
    # The project may read the store and may not write it.
    test -d '$store/v11/links' && test -d '$store/v11/files' && test -f '$store/v11/index.db'
    for target in links files; do
      if touch \"$store/v11/\$target/planted\" 2>/dev/null; then echo \"the project wrote the store (\$target)\" >&2; exit 1; fi
    done
    if [ -w '$store/v11/index.db' ]; then echo 'the project can write the store index' >&2; exit 1; fi
  "
}

report() {
  echo "projects=$1 store=$(du -sm "$root/store" | cut -f1)MB projects-total=$(du -sm "$root"/p* 2>/dev/null | awk '{s+=$1} END {print s+0}')MB"
}

for n in $(seq 1 10); do
  link_project "$n"
  case "$n" in 1 | 2 | 10) report "$n" ;; esac
done
