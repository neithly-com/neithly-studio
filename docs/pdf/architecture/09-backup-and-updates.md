# Backup and updates

_In short: everything the tool keeps lives in one Docker volume, `/data`, so that is the only thing to back up. Updating means replacing the container by a newer image. An optional second container, the updater, does it for you from the console: it copies `/data` first, starts the new version, and puts the old one back if the new one does not stay healthy._

## What to back up

Everything the tool keeps is in the volume mounted at `/data` (named `neithly-studio-data` in the installation guide):

- the database of the tool, and one database per project for Dev;
- the Git repositories of the projects. For a project with no remote repository, this is the **only copy of its code**;
- the HTTPS certificates;
- `secrets.json`, the secrets the tool made at its first start.

Nothing else needs saving. The packages of the projects (`node_modules` and package stores) can be rebuilt from the lock files, so a backup leaves them out. Only the configuration you gave when starting the container (the Compose file or the `docker run` command, and your `.env`) is outside the volume: keep it too.

> **Warning** The volume holds `secrets.json`, which opens every sealed key ([chapter 8](08-security.md)). If you copy only the database, copy that file too, and keep a backup where you would keep passwords.

### Making and restoring a backup by hand

A cold backup is the simplest: stop the tool, archive the volume, start the tool. "Cold" means nothing is writing while you copy, so the copy is consistent.

```bash
docker stop neithly-studio
docker run --rm -v neithly-studio-data:/data -v "$PWD":/backup debian:trixie-slim tar czf /backup/neithly-studio-data.tar.gz --exclude='node_modules' --exclude='.pnpm-store' --exclude='.store-view' --exclude='.shared-store' --exclude='./workspaces/*/.cache' --exclude='./workspaces/*/.local' -C /data .
docker start neithly-studio
```

To restore it, on an **empty** volume and with the tool stopped:

```bash
docker run --rm -v neithly-studio-data:/data -v "$PWD":/backup debian:trixie-slim tar xzpf /backup/neithly-studio-data.tar.gz --numeric-owner -C /data
```

A restore replaces everything the tool holds now, so keep a copy of the present data first. To read `secrets.json` without stopping the tool: `docker exec neithly-studio cat /data/secrets.json`.

A backup goes with the version that made it. The database inside may be newer than an older image can read, which is why the next section matters.

## The guard against old images on new data

Updating is a one-way trip for the database: a new version migrates it as it starts, and the change is not reversed when you go back. To keep a mistake from corrupting data, the supervisor (the process that starts everything in the image) checks two things before it changes anything:

- **No second container on the volume.** It takes a lock on `/data`. Two containers sharing one volume would corrupt the database, so the second one refuses to start. A container that was killed leaves nothing that blocks the next start.
- **No data newer than the image.** The volume holds a stamp with the newest migration it went through. If the image is older than that stamp, the start is refused, with a message that says to start the newer image or to restore a backup made before the update. Nothing was changed.

When `docker logs neithly-studio` says `refusing to start`, these are the two likely reasons. A volume with no stamp (a first start) passes. The supervisor also warns if `/data` is not a named volume, because the data would then vanish with the container.

## Updating

### Versions and tags

The tool is itself developed in a repository with three branches, each with an image tag. These are the tool's own branches, not the branches of a project ([chapter 4](04-projects-applications-environments.md)). You choose which one your installation follows.

| Branch    | Tag                                   | What it is                                    |
| --------- | ------------------------------------- | --------------------------------------------- |
| `main`    | `latest` and `v2026.12.24`-style tags | Releases. Use this one                        |
| `staging` | `staging`                             | What is being tested before the next release  |
| `dev`     | `dev`                                 | The newest merged work, on request. May break |

Work moves in one direction, `dev` to `staging` to `main`. A release is made when `main` receives it: a tag named by the day (`v2026.12.24`, then `v2026.12.24.2` if there is a second one that day), a GitHub Release with notes, an image, and the desktop installers. A day-based tag is a date, which is also how the tool compares versions.

Once a day, the tool asks GitHub whether a newer version of its branch is out and shows **New version** in the sidebar. `UPDATE_CHECK=off` stops that.

To stay on one release, use its tag instead of `latest` in the image name. `dev` and `staging` have no tag for an earlier version.

### Without the updater

Pull the new image and make the container again with the same settings. The volume keeps everything. Before you do, copy the database, as the migration cannot be undone. The steps are in `docs/user/updates.md`.

### With the updater

The **updater** is a small separate container, started from the same image, that listens on a private network. It exists for one reason: replacing a container needs the Docker socket, and whoever holds the socket controls the whole host. The tool runs the code of its users, so it must never hold the socket. The updater, which runs no user code, holds it instead.

Only an admin can trigger an update. The tool checks the role, then calls the updater with a shared secret (`UPDATER_SECRET`, 16 characters or more). The updater trusts that call and nothing else, and must never be published to the internet.

![The update sequence: the admin asks, the updater pulls, stops, copies, starts the new container and watches it.](figures/09-update-sequence.svg)

The steps, in the order of the figure:

1. **Pull** the newer image. If it is the one already running, stop here: the tool never went down.
2. **Stop the tool** and **copy `/data`** as a compressed `.tar.gz` named by date. The tool is stopped so that the copy is consistent. If the copy fails, the old tool is started again and nothing changed. Without enough disk space, the update is refused before the tool is stopped.
3. **Make the new container** from the same settings the old one had (ports, volumes, variables, network). A container started by Compose is made again as one.
4. **Wait for health.** Healthy means that both the API and the execution server answer, since without the second one the console opens but no project does. The new version then has to stay healthy for two more minutes.

An update stops the tool for a few minutes.

The copies go to a `backups` folder of the host that you give the updater (`./backups` in the Compose file of the installation guide), not inside `/data`. The three latest are kept, and so is the one made before a failed update until an update succeeds. Restoring one is described in `docs/user/updates.md`: it replaces the volume's content, after you stop the tool.

| Case                                                        | What happens                                                                                                        |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| The new version is not healthy, or stops within two minutes | The old container is started again, and the console says so, with the name of the backup                            |
| The server restarts in the middle                           | The updater notes what it does in a file beside the backups, and finishes or undoes the update when it starts again |

> **Note** The database is not restored by itself. The new version may have changed it, and restoring could lose what was written since, or fail in turn. Deciding is left to a person, who has the backup.

The updater does not update itself, because an update that replaces its own container could not report how it ended. Update it from time to time (`docker compose pull updater`, then `docker compose up -d updater`).

### Updating the code inside a project

A different kind of update has a similar name. A project holds some code that the tool wrote (the workflow engine, the admin API, the build configuration). When the tool improves that code, existing projects do not receive it by themselves, because a project's Git repository is the reference and must never be overwritten. In **Project settings → Update**, the console offers that code as a separate branch. You read it, settle any conflicts, and merge it from the editor like any change ([chapter 4](04-projects-applications-environments.md) explains merges; [chapter 5](05-the-generated-project.md) says what the tool wrote).

## When the disk fills up

A full disk is the most common way for this tool to stop working, because copies, repositories and images all live on it.

| Free space   | The console shows                                   |
| ------------ | --------------------------------------------------- |
| Under 2 GB   | A mark in the top bar                               |
| Under 500 MB | A banner on every page: the tool may no longer save |

Safe to remove: unused images and build caches (`docker image prune -a`, `docker builder prune`), and old copies in the `backups` folder, keeping the latest. Never remove the volume. Never run `docker system prune` during an update: it would remove the previous version, which is kept until the new one is checked. Size the disk for three compressed copies of `/data`.

## The desktop application

The desktop application is the same console in a window of its own (built with Electron, which wraps a web page in an application). It holds no server: the tool must already run, on your machine or on a server, and the application asks for its address. It is also the only client that can read **Local**, the project on your own computer ([chapter 4](04-projects-applications-environments.md)). Download its installer from **Preferences → Desktop application** in the console, or from the latest release at https://github.com/neithly-com/neithly-studio/releases/latest (Windows, macOS and Linux; the installers are not signed yet, so the system warns the first time). It does not update itself: download the new installer after each release.

## In the code

- `apps/updater` the updater: Docker calls in `src/docker.ts`, backups in `src/backups.ts`, the update steps and its note on disk, with their tests (ADR 0046).
- `apps/supervisor/src/guard.ts` the lock on the volume and the check that data is not newer than the image; `apps/supervisor/src/secrets.ts`.
- `apps/api/src/tool` the version check and the call to the updater (`tool-update.service.ts`).
- `apps/desktop` the desktop application (ADR 0054).
- `docs/user/updates.md` and `docs/user/installation.md` the commands for backups, restores and updates.
- `docs/dev/releases.md` branches, promotions, release tags; `scripts/release.ts`.
- ADR 0021 (the single image and `/data`), ADR 0030 (updating the code of the tool in a project), ADR 0046 (the update button), in `docs/decisions/`.
