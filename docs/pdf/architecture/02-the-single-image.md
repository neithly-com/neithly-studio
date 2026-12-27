# The single image

_In short: the whole tool is one Docker image, started with one command, and everything it keeps lives in one volume, `/data`. Inside the image, a small program called the supervisor starts five services in a fixed order and restarts any that stops. At the first start it makes every secret by itself, so there is nothing to fill in._

## Why one image

A tool that needs a database, a queue, a web server and several applications is usually installed with a long file of settings and a handful of containers. Neithly Studio was designed the other way round: one image, one command, one volume.

A **Docker image** is a packaged program with everything it needs. A **container** is a running copy of an image. A **volume** is a folder that Docker keeps outside the container, so that it survives when the container is removed or replaced. All the tool's data is in one volume, so there is one thing to back up and one thing never to delete.

The image is `ghcr.io/neithly-com/neithly-studio` (`latest` is the last release). It runs on x86-64 and ARM servers.

## Installing

On a server with Docker, the tool alone is one command (`docs/user/installation.md` has it in full, with a Docker Compose file for a server you keep):

```bash
docker run -d --name neithly-studio --restart unless-stopped --log-driver local -p 127.0.0.1:8080:80 -v neithly-studio-data:/data -e ALLOWED_HOSTS=tool.example.com ghcr.io/neithly-com/neithly-studio:latest
```

Three choices in it matter for the architecture:

- **The port.** Port 80 is inside the container, where the tool's web server listens; 8080 is reachable from the server itself only, over plain http. You put a reverse proxy (Caddy, Traefik) in front of it, and the proxy takes care of HTTPS. Without a proxy, publish `80:80` and `443:443` and set `SITE_ADDRESS=tool.example.com`: Caddy then asks for the certificate by itself.
- **The volume** `neithly-studio-data:/data` holds everything (see below).
- **`ALLOWED_HOSTS`** is your domain. The API answers only under names it knows, as a protection against DNS rebinding (a trick where a hostile site makes your browser talk to a service on your own network). `localhost` is always known: on your own machine, leave it out and open `http://localhost:8080`.

To create the first account, open the address of the tool in a browser: it asks for a name, an email address and a password, and that account is the administrator.

> **Warning** Create the first account as soon as the tool is up. Until it exists, the tool answers nothing else, but anyone who reaches the address can create it. Reach the tool through a VPN, or put an access proxy in front of it.

Docker Compose adds a second container, the updater, which makes the **Update the tool** button work ([Backup and updates](09-backup-and-updates.md)).

## The five services

![The five services of the image, the order they start in, and the volume that keeps their data.](figures/02-single-image.svg)

| Service          | Runs as          | Role                                                                                                                                                                                               |
| ---------------- | ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Caddy            | `caddy`          | A web server. It serves the files of the console, sends `/api` to the API, and gets the HTTPS certificate when `SITE_ADDRESS` is a domain.                                                         |
| API              | `neithly-studio` | The server of the console. The only app that writes to the tool's database.                                                                                                                        |
| Execution server | root             | Git repositories, installs, checks and Dev. It makes one system user per project and runs each project's commands as that user.                                                                    |
| PostgreSQL       | `postgres`       | The tool's own database, and one database per project for Dev.                                                                                                                                     |
| Valkey           | `valkey`         | A fast in-memory store. The tool itself only pings it for its health check; it is here for the projects run in Dev, whose workflow engines use it as a queue (chapter 6). Losing it loses nothing. |

PostgreSQL, Valkey, the API and the execution server listen on `127.0.0.1` only. Only Caddy faces the outside. The supervisor, below, is the sixth process: it starts the five services. Each process gets only the environment variables it needs: Caddy and the execution server never see the password of the tool's database.

The execution server runs as root because it must create the system users and run commands as them. The code of your projects therefore runs on the same machine as the tool, separated by system users, folder modes and passwords it cannot read. This is an accepted limit for an installation that a team controls; ADR 0021 says why.

## The supervisor

A container normally runs one program. Here, that program is the **supervisor**, a small Node process that starts and watches the five services.

Before it starts anything, it runs its **guards**: a lock on the volume and a check that the data is not newer than the image ([Backup and updates](09-backup-and-updates.md) explains them). Then it starts the services in an order that matters, because some wait for others (the numbers of the figure):

1. **PostgreSQL first.** It makes the folders of `/data`, the secrets file if it is missing, and the databases and roles the tool needs, then waits until PostgreSQL answers.
2. **Valkey second.**
3. **Then the other three together:** the execution server, the API and Caddy. The API applies the database migrations before it answers.

The image is declared healthy when the API and the execution server both answer their `/health`; the first start may take a few minutes.

If a process stops, the supervisor starts it again, waiting a little longer each time it stops in a row. While a service is down, the code of a project, which runs on the same machine, could take its port and receive what was meant for it, passwords included. So the supervisor pauses the execution server, which stops Dev, and stops what is left of the projects' processes; they come back once the service listens again. When the container stops, the supervisor stops Caddy, the API and the execution server first, because they use the others, then Valkey and PostgreSQL.

## Secrets and the volume

At the first start, the supervisor makes six random secrets and writes them to `/data/secrets.json`, a file only root can read: four passwords (the API and the execution server each get one for PostgreSQL and one for Valkey) and two keys, `EXECUTOR_SECRET` and `ENVIRONMENT_KEYS_SECRET`. [Security](08-security.md) says what each one protects. A newer image may add a secret that the file lacks; a file that is damaged stops the start instead of being replaced, because making `ENVIRONMENT_KEYS_SECRET` again would make every sealed key unreadable.

`/data` holds the database, Valkey's files, the git repositories of the projects, the tools that extensions install, the extensions, Caddy's certificates, and `secrets.json`. It is the only thing to back up, and secrets.json must be copied apart from the server (chapter 9). Never remove it.

## Settings

No setting is required on your own machine. On a server, you set `ALLOWED_HOSTS` or `SITE_ADDRESS`. A few others, listed on the installation page of the user guide, say whether the tool may contact addresses on a private network (`ENVIRONMENT_ADDRESSES`), which npm registry to use (`NPM_REGISTRY`), and whether to look for updates (`UPDATE_CHECK`).

## In the code

- `apps/supervisor/src`: `config.ts` (ports, paths and what each process receives), `main.ts` (start and stop order), `supervise.ts` (restarts), `secrets.ts`, `guard.ts`.
- `Dockerfile` at the root of the repository, and `apps/web/Caddyfile`.
- `docs/user/installation.md`: the install page for people who use the tool.
- ADR 0021 (`docs/decisions/0021-single-image.md`): why a single image.
