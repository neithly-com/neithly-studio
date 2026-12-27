# 0046. The update button: an updater beside the tool

Date: 20 December 2026. Status: accepted on 20 December 2026. Built, step 3 of #663: the updater
(`apps/updater`), `GET`/`POST /tool/update` of the API, and the button of the settings.
Completes ADR 0040, which set the button aside.

## Context

The tool tells that a newer image is out (ADR 0040). Replacing the container needs the Docker socket,
which gives whoever holds it the whole host: the tool, which runs the code of its users, must not
hold it.

## Decision

- **A second container, optional, holds the socket**: the updater (`apps/updater`), started by hand
  next to the tool, from the same image (`node /app/updater/src/main.ts`). Without it the console
  offers no button and the instance is updated as before. It has no dependency, speaks to the Docker
  Engine over its socket, and listens on a private network.
- **Only an Admin triggers it.** The API checks the role (ADR 0039) and calls the updater with a
  shared secret (`UPDATER_SECRET`, at least 16 characters, bearer). Only `GET /health` wants none: the
  image's health check asks it when the tool's port does not answer, as in the updater's container. The updater trusts that call and
  nothing else; it is never published to the internet.
- **The update**, in this order:
  1. pull the image the container was made from: if it is the one that runs, stop there, the tool
     never went down;
  2. stop the tool, and **back up its volume cold**: `/data` as a tar (see the last section), copied while nothing writes
     in it. Three backups are kept (`KEEP_BACKUPS`). If the backup fails, the old tool is started
     again and nothing changed;
  3. rename the old container `<name>-previous`, make the new one from the same configuration (what
     the user gave: ports, volumes, variables, network; not what the old image set, which the new
     image sets again), start it.
     Once its tag has moved (a pull made before), Docker may no longer have the old image: whatever
     the new image sets is then left to it, and what describes the image (its version) is always the new image's;
  4. wait for it to be healthy (six minutes: it migrates its database first). Then remove the old one.
- **When the new version fails**, the old container is put back and started, and the console says so
  with the name of the backup. **The database is not restored by itself**: a migration of the new
  version may have changed it, and what is lost by restoring is a decision for a person. This is
  simpler and safer than a restore that could itself fail.
- **The updater is not updated by itself.** It changes little, and an update that replaces its own
  container could not report how it ended.

## The favourite installation (20 December 2026, #663)

The way the docs recommend is **the Docker container from the GHCR image, with the updater next to
it in one Compose file** (`docs/user/installation.md`, step 2). The tool and the updater are two
services of the same file; the updater reaches the tool by its service name, and the secret sits in
an `.env`. What the updater needs is the Docker socket (read-write), a folder for the backups, and
`UPDATER_SECRET`; the tool needs `UPDATER_URL` and the same secret. A watchtower was rejected: it
replaces a container without a backup and without telling the console. The updater keeps the
labels and the network aliases of the container, so a Compose container stays managed by Compose
after an update. Building from the repository stays possible, as a second way. The VPS of the
maintainer builds from the repository today: it moves to the image by pulling it and running this
Compose file (its description is in the pull request, nothing is done to it from here).

## Rejected

- The Docker socket in the tool: the tool would hold the host.
- A restore of the database on failure: it can lose what was written since, and fail itself.
- A hot backup (`pg_dump`) taken inside the tool: it needs the tool's own credentials and leaves
  the repositories and secrets of the volume out. The cold copy of `/data` takes everything, at the
  price of a short stop the update needs anyway.
- A new image for the updater: one more to publish, for a few hundred lines.

## Consequences

The volume is copied whole, repositories included, compressed: three copies, and a protected one. The disk is the user's to size. A configuration changed with `docker update` after the
tool was made is kept (the host configuration is copied); a network created later than the container is not.

## A cut or failing update (23 December 2026)

An audit of failures found that an updater cut while it checked the new version left
`<name>-previous`, and that the next update then removed the tool that ran and started that old
container; that one healthy answer was enough to remove the old version; and that a cut during the
copy left the tool stopped. The update is now this:

- **It notes what it does** in `update.json`, beside the backups: the id of the container it
  replaces, written before the tool stops. An updater that starts with that note finishes or undoes
  the update, from the containers Docker has: the old one started again, its name given back, or the
  new one checked.
- **It removes a container left as `<name>-previous`** before renaming, and on failure removes only a
  container it made itself, which carries a label. After a cut, a new version that cannot start is
  put back, and a container someone made by hand is left alone. A tool that cannot be started again
  is said broken.
- **The new version must stay healthy for two minutes** after its first healthy check: it is put back
  if it stops or if two checks fail. Healthy means the API and the executor (since 2026-12-27, #2167):
  without the executor the console opens but no project does. Keeping the old container stopped until the next update was set
  aside: it carries the labels of its Compose service and its restart policy, so Compose or Docker
  could start two tools on one volume.
- **Backups are gzip at its fastest level** (`.tar.gz`, about a seventh of the size on the test
  install). The one made before a version that failed is kept until an update goes through, and an
  update is refused before the tool stops when the disk lacks the room of the last copy. The caches
  of the projects are still copied: the Docker archive holds the hard links of the pnpm store, which
  cannot be left out of the stream without breaking the files that point to them.
