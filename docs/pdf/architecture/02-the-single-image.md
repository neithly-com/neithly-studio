# The single image

_In short: the whole tool is one Docker image, started with one command, and everything it keeps lives in one volume, `/data`. Inside the image, a small program called the supervisor starts five services in a fixed order and restarts any that stops. At the first start it makes every secret by itself, so there is nothing to fill in._

## Why one image

A tool that needs a database, a queue, a web server and several applications is usually installed with a long file of settings and a handful of containers. Neithly Studio was designed the other way round: one image, one command, one volume.

A **Docker image** is a packaged program with everything it needs. A **container** is a running copy of an image. A **volume** is a folder that Docker keeps outside the container, so that it survives when the container is removed or replaced. The tool puts all its data in one volume, so there is one thing to back up and one thing never to delete.

The image is `ghcr.io/neithly-com/neithly-studio` (`latest` is the last release). It runs on x86-64 and ARM servers.

## The install command

On a server with Docker, the tool alone is one command, written on one line so that it also runs in PowerShell:

```bash
docker run -d --name neithly-studio --restart unless-stopped --log-driver local -p 127.0.0.1:8080:80 -v neithly-studio-data:/data -e ALLOWED_HOSTS=tool.example.com ghcr.io/neithly-com/neithly-studio:latest
```

Each part has a reason.

| Part                                | Meaning                                                                                                                                                                                                                                                                                   |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `-d --name neithly-studio`          | Run in the background, under a name you can use later (`docker logs neithly-studio`).                                                                                                                                                                                                     |
| `--restart unless-stopped`          | Docker starts the container again after a crash or a reboot of the server.                                                                                                                                                                                                                |
| `--log-driver local`                | Docker rotates the logs, so they do not fill the disk.                                                                                                                                                                                                                                    |
| `-p 127.0.0.1:8080:80`              | Port 80 is inside the container, where the tool's web server listens. Port 8080 is the one on your server, reachable from the server itself only, over plain http. You put a reverse proxy (Caddy, Traefik) in front of it, and the proxy takes care of HTTPS.                            |
| `-v neithly-studio-data:/data`      | The volume that holds everything.                                                                                                                                                                                                                                                         |
| `-e ALLOWED_HOSTS=tool.example.com` | Your domain. The API answers only under names it knows, as a protection against DNS rebinding (a trick where a hostile site makes your browser talk to a service on your own network). `localhost` is always known: on your own machine, leave this out and open `http://localhost:8080`. |

Without a proxy, the tool can hold its own domain and its own HTTPS certificate: publish `80:80` and `443:443`, and set `SITE_ADDRESS=tool.example.com` instead of `ALLOWED_HOSTS`. Caddy then asks for the certificate by itself.

To create the first account, open the address of the tool in a browser: it asks for a name, an email address and a password, and that account is the administrator.

> **Warning** Create the first account as soon as the tool is up. Until it exists, the tool answers nothing else, but anyone who reaches the address can create it. Reach the tool through a VPN, or put an access proxy in front of it.

The one-line command is the quickest way to try the tool. For a server you keep, use Docker Compose instead: the same container plus the updater, a second container that makes the **Update the tool** button work. Its `compose.yaml` is in `docs/user/installation.md`, and [Backup and updates](09-backup-and-updates.md) describes the updater.

## The five services

![The five services of the image, the order they start in, and the volume that keeps their data.](figures/02-single-image.svg)

| Service          | Port                   | Runs as          | Role                                                                                                                                                                                                                     |
| ---------------- | ---------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Caddy            | 80 (443 with a domain) | `caddy`          | A web server. It serves the files of the console, sends `/api` to the API, and gets the HTTPS certificate when `SITE_ADDRESS` is a domain.                                                                               |
| API              | 3000                   | `neithly-studio` | The server of the console. The only app that writes to the tool's database.                                                                                                                                              |
| Execution server | 3200                   | root             | Git repositories, installs, checks and Dev. It makes one system user per project and runs each project's commands as that user.                                                                                          |
| PostgreSQL       | 5432                   | `postgres`       | The tool's own database, and one database per project for Dev.                                                                                                                                                           |
| Valkey           | 6379                   | `valkey`         | A fast in-memory store. The tool itself hardly uses it: it is here for the projects run in Dev, whose workflow engines use it as a queue ([chapter 3](03-console-api-and-execution-server.md)). Losing it loses nothing. |

PostgreSQL, Valkey, the API and the execution server listen on `127.0.0.1` only. Only Caddy faces the outside. The supervisor, below, is the sixth process: it starts the five services.

Each process gets only what it needs. The supervisor builds its environment variables one by one, and nothing of the container's environment passes through unless it is named. Caddy and the execution server never see the password of the tool's database. Caddy's admin endpoint is turned off, because the code of a project runs on the same machine and could otherwise reach it.

The execution server runs as root because it must create the system users and run commands as them. The code of your projects therefore runs on the same machine as the tool, separated by system users, folder modes and passwords it cannot read. This is an accepted limit for an installation that a team controls; ADR 0021 says why.

## The supervisor

A container normally runs one program. Here, that program is the **supervisor**: a small Node process, with no dependency, that starts and watches the five services.

### Start order

The order matters, because some parts wait for others.

Before any process starts, the supervisor runs its **guards**: it takes a lock on the volume, so that a second container cannot use it, and checks that the data is not newer than the image. A refusal here changes nothing on the volume. Then the numbers of the figure begin:

1. **Folders, secrets and PostgreSQL first.** It makes the folders of `/data`, each owned by the one process that uses it, and the secrets file if it is missing. At the very first start, it makes the database. At every start it writes the access rules, waits until PostgreSQL answers, then makes or resets the tool's role and database, and the role the execution server uses to create the databases of Dev.
2. **Valkey second.** It writes the configuration and the users, starts Valkey, and waits until it listens.
3. **Then the other three together:** the execution server, the API and Caddy.

The API applies the database migrations (the SQL that brings the tables to the shape the code expects) before it answers. Once it does, the supervisor notes in the volume up to which migration the data went. The image is declared healthy when the API on port 3000 and the execution server on port 3200 both answer `/health`; the first start may take a few minutes.

### Restarts

If a process stops, the supervisor starts it again. The wait is one second, doubles each time the process stops again in a row, and never exceeds 30 seconds. A process that ran for a minute is considered recovered, and its next wait is one second again.

While a service is down, the code of a project, which runs on the same machine, could take its port and receive what was meant for it, passwords included. So the supervisor pauses the execution server, which stops Dev, and stops what is left of the projects' processes. They come back once the service listens again.

### Stopping

When the container stops, the supervisor stops Caddy, the API and the execution server first, because they use the others, then Valkey and PostgreSQL. A process that does not stop within 8 seconds is killed.

## Secrets

At the first start, the supervisor makes six random secrets and writes them to `/data/secrets.json`, a file only root can read. They are:

- the password of the API in PostgreSQL;
- the password of the API in Valkey;
- `ENVIRONMENT_KEYS_SECRET`, which seals the admin keys of the environments;
- `EXECUTOR_SECRET`, which the API uses to call the execution server;
- the password of the execution server in PostgreSQL;
- the password of the execution server in Valkey. With the previous one, it makes the roles and users of Dev.

A newer image may add a secret that the file lacks: it is made and added. A file that is damaged stops the start instead of being replaced, because making `ENVIRONMENT_KEYS_SECRET` again would make every sealed key unreadable.

> **Warning** Keep a copy of `secrets.json` apart from the server. Without `ENVIRONMENT_KEYS_SECRET`, no stored admin key opens any more.

## The volume

`/data` holds the database, Valkey's files, the git repositories of the projects (in `workspaces`), the tools that extensions install (`toolchains`), the extensions, Caddy's certificates, and `secrets.json`. It is the only thing to back up. Never remove it.

## Settings

No setting is required to start the tool on your own machine. On a server, you set `ALLOWED_HOSTS` or `SITE_ADDRESS` (above). Others, listed on the installation page of the user guide, say whether the tool may contact addresses on a private network (`ENVIRONMENT_ADDRESSES`), which npm registry to use (`NPM_REGISTRY`), and whether to look for updates (`UPDATE_CHECK`). The supervisor passes each variable only to the process that reads it.

## In the code

- `apps/supervisor/src/config.ts`: the ports, the paths of `/data` and what each process receives.
- `apps/supervisor/src/main.ts`: the start and stop order. `supervise.ts`: the restarts. `secrets.ts`: the secrets. `guard.ts`: the lock and the version check.
- `Dockerfile` at the root of the repository, and `apps/web/Caddyfile`.
- `docs/user/installation.md`: the install page for people who use the tool.
- ADR 0021 (`docs/decisions/0021-single-image.md`): why a single image. ADR 0046 (`docs/decisions/0046-update-button.md`): the updater. ADR 0054 (`docs/decisions/0054-desktop-application.md`): the desktop application.
