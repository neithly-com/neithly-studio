# Updates and backups

Keep the tool up to date, and keep a copy of what it holds.

## Update

The console tells you when a newer version is out: **Preferences → Version of the tool** shows the
version that runs, the newer one, what it brings and the commands below, and the sidebar shows a
"New version" link until you update. The tool follows the branch its image was made from (`main`,
the releases, for `latest`); set `UPDATE_CHANNEL` to follow another one. It asks GitHub once a day,
and says nothing when it cannot reach it. Set `UPDATE_CHECK=off` to never ask.

The new version migrates the database as it starts, and cannot go back. Copy the database first:

```bash
tool=$(docker ps -a --format '{{.Names}}' | grep -xE 'neithly-studio|nocode' | head -n 1)
db=$(docker exec -u postgres "$tool" psql -d postgres -Atc "select datname from pg_database where datname in ('neithly_studio', 'nocode') and datallowconn")
docker exec -u postgres "$tool" pg_dump -Fc "$db" > before.dump &&
docker pull ghcr.io/neithly-com/nocode-platform:latest &&
docker rm -f "$tool"
```

With Compose, run `docker compose pull && docker compose up -d` instead. Otherwise run the same
`docker run` as at the start. The volume `neithly-studio-data` keeps everything. Pull the
tag you started from: `staging`, `dev` or a release. An image you built yourself is updated with
`git pull`, then `docker build -t neithly-studio .`, in place of `docker pull`.

### From the console

With the Compose file of [the installation](installation.md#2-start-the-tool), the updater is already there. Without it, there is no button, and
the section says so: you update by hand as above. A tool run from its sources does not know its
version, so it has no button either: update it with `git pull` and start it again. An **updater** container next to the tool replaces it for you, when
an admin chooses **Update the tool** in **Preferences → Version of the tool**. The tool never holds
the Docker socket: only the updater does, so keep it on a private network and never publish its port.

To add one to a tool started with `docker run`:

```bash
docker network create neithly-studio-net
docker network connect neithly-studio-net neithly-studio
docker run -d --name neithly-studio-updater --restart unless-stopped --network neithly-studio-net \
  -v /var/run/docker.sock:/var/run/docker.sock -v /srv/neithly-studio-backups:/backups \
  -e UPDATER_SECRET=<a secret of 16 characters or more> \
  --entrypoint node ghcr.io/neithly-com/nocode-platform:latest /app/updater/src/main.ts
```

Then give the tool the same secret and the address of the updater, and make its container again with
them (`docker rm -f neithly-studio`, then the same `docker run` as at the start, with
`-e UPDATER_URL=http://neithly-studio-updater:3300 -e UPDATER_SECRET=<the same secret>` and
`--network neithly-studio-net`).

An update stops the tool for a few minutes: the updater fetches the image, stops the tool, copies
its whole volume, compressed, to the `backups` folder, makes the container again from the same
settings (a Compose container stays one), and waits until it is healthy, then two more minutes to see
that it stays so. If the new version does not, the previous one is started again and the console says
so, with the name of the backup. The three latest copies are kept, and the one made before a version
that failed until an update goes through. When the disk lacks the room of the last copy, the update
is refused before the tool stops. An updater cut in the middle (a restart of the server) finishes or
undoes the update when it starts again. **The database is not restored by itself**: the new version may have changed it,
and the backup is yours to use. A version that keeps the repositories of the projects apart from their folders moves them at its first start: a previous version put back over it does not find them until the backup is restored. The updater is not updated by this button: run
`docker compose pull updater && docker compose up -d updater` from time to time.

### Restore a backup of the button

The button keeps its copies of the volume in the `backups` folder, named by their date, such as
`2026-12-23T04-10-00Z.tar.gz`. Restoring one **replaces everything the tool holds now**: what was done
since the copy is lost. Keep a copy of the present data first ([Back up](updates.md#back-up)), then, from the
folder that holds `backups`:

```bash
docker stop neithly-studio
docker run --rm -v neithly-studio-data:/data -v "$PWD/backups":/backups:ro debian:trixie-slim \
  sh -c 'tar tf /backups/2026-12-23T04-10-00Z.tar.gz > /dev/null \
    && find /data -mindepth 1 -delete \
    && tar xpf /backups/2026-12-23T04-10-00Z.tar.gz --numeric-owner --strip-components=1 -C /data' \
  && docker start neithly-studio
```

Put the name of your copy, twice. It is listed before anything is removed, which stops on most
damaged copies. If the second command fails, the tool stays stopped: do not start it on a volume half
restored, run the command again, with another copy if need be. Without Compose, `backups` is the
folder you gave the updater, such as `/srv/neithly-studio-backups`.

A copy goes with the version that made it. After an update that failed, the previous version already
runs again. After one that went through, go back to the previous version first: with Compose, put its
tag, such as `v2026.12.20`, in the `image:` of the tool, then run
`docker compose up --no-start neithly-studio` before the commands above. Without Compose, run
`docker rm -f neithly-studio`, then your `docker run` command with that tag, written `docker create`
and without `-d`. `dev` and `staging` have no tag for an earlier version: build the image from its
commit.

## Coming from No-code platform

The tool was named No-code platform before it became Neithly Studio. An install made then updates
as usual and keeps everything: at its first start, the new version renames its database and its
internal accounts. API keys, sessions, projects, `nocode.json`, the `NOCODE_…` variables and the
`nocode` command keep working. The secrets the tool makes for Dev change once: copy them again where
you use them outside the tool.

The container and the volume keep their old names, `nocode` and `nocode-data`, so put these names in
the commands of this page. To rename them too, copy the volume, with the tool stopped. The old
volume stays as it was, to go back to:

```bash
docker stop nocode
docker volume create neithly-studio-data
docker run --rm --entrypoint sh -v nocode-data:/from:ro -v neithly-studio-data:/to \
  ghcr.io/neithly-com/nocode-platform:latest -c "cp -a /from/. /to/"
docker rm nocode
```

Then start the tool as in [the installation](installation.md#2-start-the-tool), with your settings.
Copy the volume **before** the first start of the new version to have the simplest way back: the
old container on the old volume. Delete `nocode-data` once all is well.

Once the new version has run on a volume, the previous one does not start on it: the database has
its new name, and the previous version fails rather than start empty. That is also what you see if
the new version is not healthy and the updater puts the previous one back. Give the names back, with
the previous version running:

```bash
docker exec -u postgres nocode psql -d postgres -v ON_ERROR_STOP=1 \
  -c 'DROP DATABASE nocode' -c 'ALTER DATABASE neithly_studio RENAME TO nocode' \
  -c 'REVOKE CONNECT ON DATABASE postgres FROM nocode_executor' -c 'DROP ROLE nocode_executor' \
  -c 'ALTER ROLE neithly_studio_executor RENAME TO nocode_executor'
docker restart nocode
```

The changes the new version made to the database stay. If you made `before.dump` just before this
update, put the data back as it was then with the commands below. After an update from the console,
restore the copy of the volume instead: an older `before.dump` would bring back older data.

```bash
docker exec -u postgres nocode psql -d postgres -c 'DROP DATABASE nocode WITH (FORCE)'
docker exec -i -u postgres nocode pg_restore --create --exit-on-error -d postgres < before.dump
docker restart nocode
```

## Back up

`neithly-studio-data` is the only thing to back up: the database, the repositories (the only copy of the
code of a project without a remote), the certificates and the secrets. With the tool stopped, and
without what it can make again:

```bash
docker stop neithly-studio
docker run --rm -v neithly-studio-data:/data -v "$PWD":/backup debian:trixie-slim \
  tar czf /backup/neithly-studio-data.tar.gz \
  --exclude='./workspaces/*/work' --exclude='./workspaces/*/.pnpm-store' \
  --exclude='./workspaces/*/.cache' --exclude='./workspaces/*/.local' -C /data .
docker start neithly-studio
```

To restore it, on an empty volume, with the tool stopped:

```bash
docker run --rm -v neithly-studio-data:/data -v "$PWD":/backup debian:trixie-slim \
  tar xzpf /backup/neithly-studio-data.tar.gz --numeric-owner -C /data
```

The backup holds your secrets: keep it where you would keep passwords. If you only copy the
database, also copy `/data/secrets.json`, without which no saved key can be opened again:

```bash
docker exec neithly-studio cat /data/secrets.json
```
