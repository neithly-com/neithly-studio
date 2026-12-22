# Installation

The tool is one Docker image and one volume. The image holds the console, the API, the execution
server, PostgreSQL and Valkey.

## Before you start

The tool has no accounts. Whoever reaches its address sees the projects, reads their code and
commits to their repositories. Do not open it to the whole internet: reach it through a VPN
(Tailscale, WireGuard) with ports 80 and 443 closed to the outside, or put an access proxy in front
of it.

## 1. Prepare the server

Install [Docker Engine](https://docs.docker.com/engine/install/). Then, two settings worth making:

- Docker does not rotate the logs of containers by default. Put `{"log-driver": "local"}` in
  `/etc/docker/daemon.json`, then run `sudo systemctl restart docker`.
- Valkey needs Linux not to refuse it memory when it saves. Put `vm.overcommit_memory = 1` in
  `/etc/sysctl.d/valkey.conf`, then run `sudo sysctl --system`.

## 2. Start the tool

The image is published at `ghcr.io/neithly-com/nocode-platform`. `latest` is the last release. The
way we recommend is Docker Compose, with the tool and its updater (the container that makes the
**Update the tool** button of the console work). Put this in `compose.yaml`, and a secret of 16
characters or more in `.env` next to it (`UPDATER_SECRET=…`), then run `docker compose up -d`:

```yaml
services:
  nocode:
    image: ghcr.io/neithly-com/nocode-platform:latest
    container_name: nocode
    restart: unless-stopped
    ports: ["80:80", "443:443"]
    volumes: ["nocode-data:/data"]
    environment:
      SITE_ADDRESS: tool.example.com
      UPDATER_URL: http://updater:3300
      UPDATER_SECRET: ${UPDATER_SECRET}
  # Replaces the tool by its newer image when an admin asks for it (see "Update").
  # It holds the Docker socket, so the tool does not: never publish its port.
  updater:
    image: ghcr.io/neithly-com/nocode-platform:latest
    container_name: nocode-updater
    restart: unless-stopped
    entrypoint: ["node", "/app/updater/src/main.ts"]
    volumes: ["/var/run/docker.sock:/var/run/docker.sock", "./backups:/backups"]
    environment:
      UPDATER_SECRET: ${UPDATER_SECRET}
volumes:
  nocode-data:
    name: nocode-data
```

Without Compose, or without the updater, the tool alone is one command:

```bash
docker run -d --name nocode --restart unless-stopped \
  -p 80:80 -p 443:443 -v nocode-data:/data \
  -e SITE_ADDRESS=tool.example.com \
  ghcr.io/neithly-com/nocode-platform:latest
```

On your own machine, without a domain, replace the `docker run` by this one, then open
<http://localhost:8080>:

```bash
docker run -d --name nocode --restart unless-stopped \
  -p 127.0.0.1:8080:80 -v nocode-data:/data ghcr.io/neithly-com/nocode-platform:latest
```

### Another version

| Tag              | What it is                                      |
| ---------------- | ----------------------------------------------- |
| `latest`         | The last release, made from `main`              |
| `v2026.12.20`, … | A given release, to stay on it                  |
| `staging`        | What is being tested before the next release    |
| `dev`            | Every change as soon as it is merged: may break |

The tool follows the branch its image was made from, and tells about the newer versions of that
branch. To build the image yourself from the repository instead, which takes a few minutes:

```bash
git clone https://github.com/neithly-com/nocode-platform.git
cd nocode-platform
docker build -t nocode .
```

Then use `nocode` instead of the name of the image. An image built this way does not know its
version: update it from its source.

### Settings

None is required. At its first start, the tool makes its secrets and its database.

| Variable                        | Effect                                                                                                                                                                  |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SITE_ADDRESS`                  | The domain of the tool, which points to the server. Caddy gets its HTTPS certificate. Without it, the tool responds over http on port 80                                |
| `ALLOWED_HOSTS`                 | Other names the tool responds to, separated by commas, such as the name of the server in your VPN. It refuses a page served under any other name, against DNS rebinding |
| `ENVIRONMENT_ADDRESSES`         | `public`: the tool only connects to environments on the internet, never to the server or its network. `any` by default                                                  |
| `LOG_LEVEL`                     | The level of the logs: `info` by default                                                                                                                                |
| `UPDATE_CHECK`                  | `off`: the tool never asks GitHub whether a newer version is out. Without internet, it shows nothing anyway                                                             |
| `UPDATE_CHANNEL`                | The branch whose newer versions the tool tells, over that of its image: `staging`, `dev`…                                                                               |
| `UPDATER_URL`, `UPDATER_SECRET` | The updater next to the tool and its secret, together: they turn on the update button of the console (see "From the console" below)                                     |
| `GITHUB_CLIENT_ID`              | With `GITHUB_CLIENT_SECRET`: the OAuth App that lets people sign in with GitHub (see "Sign in with GitHub" below). Without them the button is not shown                 |
| `GITHUB_CLIENT_SECRET`          | The secret of that OAuth App. Keep it out of the repository                                                                                                             |

Behind a platform that already holds ports 80 and 443 (Coolify, Dokploy…), leave `SITE_ADDRESS` out,
send the platform to port 80 of the container, and put the domain in `ALLOWED_HOSTS`. The platform
takes care of HTTPS.

## 3. Check

```bash
docker ps
docker logs nocode
```

The container is `healthy` once the API responds.

## 4. Create the first account

Open the tool: it asks for the first account, which is its admin. Give a name, an email address and a
password of 8 characters at least. From then on, everyone signs in, and **Sign out** is in the menu of
your name, at the bottom of the sidebar. Then make [your first project](first-project.md).

Until this account exists, anyone who reaches the address of the tool can create it: create it as soon
as the tool is up, and after updating a tool that had no accounts yet.

## 5. Invite people

An admin opens **People** in the sidebar. Each person has a role:

- **Admin** sees every project, creates them, and manages the people. At least one admin always remains.
- **Developer** edits the code, deploys and acts on the runs of their projects.
- **Reader** reads their projects and changes nothing: the pages show all they hold, marked **Read only** at
  the top, without the buttons that write.

A developer or a reader sees only the projects an admin gives them: the others are nowhere in their
console. Only an admin creates a project.

To invite someone, choose **Invite someone**, pick a role and tick the projects, then
**Create the link** and give it to the person as you like: no email is sent. The link works once, and
ends after 7 days. The person opens it, gives a name, an email address and a password, and is signed
in, with their projects. **Invitations waiting** lists the links not used yet, with their role, their
projects, who made them and when: copy a link again there, or revoke it.

The pencil of a person changes their role and their projects.

After an update from a version where everyone saw every project, the developers and the readers see
none until an admin gives them theirs: **People** marks them **No project**. A link made before that
update still works, but can no longer be shown: revoke it and make another if you lost it.

Other things an admin does to someone else, from the **…** of their row in **People**:

- **Reset the password**: makes a link for someone who forgot theirs. It works once and ends after an
  hour. Choosing **Stop the current password** also signs them out everywhere now, for an account that
  may be in other hands. No email is sent: give the link as you like, it is shown only once.
- **Disable the account**: the person is signed out at once and cannot sign in again, by password, passkey, GitHub
  or API key, until you **Enable** it. Nothing they made is lost.
- **Hand the admin role over**: they become an admin and you become a developer, in one move. You keep
  every project there is.
- **Remove from the tool**: the person is signed out at once and their account is closed; what they did
  in the projects stays.

**Activity**, at the bottom of the page, lists the sign-ins and sensitive changes of every account (password, address, role,
passkeys, GitHub, devices signed out), kept for 180 days.

A new password must be 8 characters at least, not one that everybody tries first (`password123`,
`12345678`…), and not made of the person's name or email address.

## 6. Sign in with a passkey

In **Account**, **Passkeys** lists the passkeys of your account. Give one a name (the device, say)
and choose **Make a passkey**: the browser asks for your fingerprint, your face, a PIN or your
password manager. On the sign-in screen, **Sign in with a passkey** then signs you in with no password
to type. A passkey works only at the address of the tool where it was made, over HTTPS (or on
localhost): if the tool moves to another name, make your passkeys again, and sign in with your
password meanwhile.

## 7. Sign in with GitHub

Optional. In GitHub, **Settings → Developer settings → OAuth Apps → New OAuth App**: give any name,
your site as the homepage, and, as the authorization callback URL, the address of the tool followed
by `/api/session/github/callback` (for example `https://tool.example.com/api/session/github/callback`).
Copy the client id, make a client secret, and give both to the tool as `GITHUB_CLIENT_ID` and
`GITHUB_CLIENT_SECRET`, then restart it.

The sign-in screen then offers **Sign in with GitHub**. A GitHub account is linked to an account by
its owner, never by guess: signed in, open **Account**, **GitHub**, and choose **Link GitHub**;
or choose **Join with GitHub** on an invitation, which makes the account from your GitHub name and
verified email address, with no password. A GitHub account nobody linked signs in nothing. An account
made with GitHub keeps no password: make a passkey before unlinking GitHub from it.

## The desktop application

If you prefer a window of its own to a tab of your browser, install the desktop application. It is
the same console, in a window: it holds no server, so the tool must run first (steps 1 to 4).

1. Download the installer of your system: the discreet **Desktop app** button at the right of the
   top bar (it goes once pressed; a browser cannot tell that the application is installed), in the
   tool, **Preferences**, **Desktop application**, or
   the [last release](https://github.com/neithly-com/nocode-platform/releases/latest): `.exe` for
   Windows, `.dmg` for macOS, `.AppImage` for Linux (`chmod +x` it, then run it). A tool that
   follows `staging` or `dev` offers the installers of that branch, rebuilt at each push.
2. Open it. The installers are not signed yet, so the system warns the first time: on Windows,
   **More info** then **Run anyway**; on macOS, right-click the application, **Open**.
3. The application opens `http://localhost:8080`. If your tool is elsewhere, or does not answer, it
   asks for its address. **File → Change the server…** (`Ctrl Shift S`, `Cmd Shift S` on macOS)
   asks again.

Local, the project on your computer, runs in the application only (see [Environments](environments.md#local)). The address is kept on your machine. A link to another website opens in your browser. The
application does not update itself yet: download the new installer after a release.

## What runs in the container

| Process          | User       | Role                                                          |
| ---------------- | ---------- | ------------------------------------------------------------- |
| Caddy            | `caddy`    | The site, and `/api`; the only one reachable from outside     |
| API              | `nocode`   | Projects; the only one to read the secrets of the tool        |
| Execution server | root       | Repositories, checks and Dev, each as the user of its project |
| PostgreSQL       | `postgres` | The database of the tool, and one per project for Dev         |
| Valkey           | `valkey`   | Wakes up the workflows of Dev                                 |

## Update

The console tells you when a newer version is out: **Preferences → Version of the tool** shows the
version that runs, the newer one, what it brings and the commands below, and the sidebar shows a
"New version" link until you update. The tool follows the branch its image was made from (`main`,
the releases, for `latest`); set `UPDATE_CHANNEL` to follow another one. It asks GitHub once a day,
and says nothing when it cannot reach it. Set `UPDATE_CHECK=off` to never ask.

The new version migrates the database as it starts, and cannot go back. Copy the database first:

```bash
docker exec -u postgres nocode pg_dump -Fc nocode > before.dump
docker pull ghcr.io/neithly-com/nocode-platform:latest
docker rm -f nocode
```

With Compose, run `docker compose pull && docker compose up -d` instead. Otherwise run the same
`docker run` as at the start. The volume `nocode-data` keeps everything. Pull the
tag you started from: `staging`, `dev` or a release. An image you built yourself is updated with
`git pull`, then `docker build -t nocode .`, in place of `docker pull`.

### From the console

With the Compose file of step 2, the updater is already there. Without it, there is no button, and
the section says so: you update by hand as above. A tool run from its sources does not know its
version, so it has no button either: update it with `git pull` and start it again. An **updater** container next to the tool replaces it for you, when
an admin chooses **Update the tool** in **Preferences → Version of the tool**. The tool never holds
the Docker socket: only the updater does, so keep it on a private network and never publish its port.

To add one to a tool started with `docker run`:

```bash
docker network create nocode-net
docker network connect nocode-net nocode
docker run -d --name nocode-updater --restart unless-stopped --network nocode-net \
  -v /var/run/docker.sock:/var/run/docker.sock -v /srv/nocode-backups:/backups \
  -e UPDATER_SECRET=<a secret of 16 characters or more> \
  --entrypoint node ghcr.io/neithly-com/nocode-platform:latest /app/updater/src/main.ts
```

Then give the tool the same secret and the address of the updater, and make its container again with
them (`docker rm -f nocode`, then the same `docker run` as at the start, with
`-e UPDATER_URL=http://nocode-updater:3300 -e UPDATER_SECRET=<the same secret>` and
`--network nocode-net`).

An update stops the tool for a few minutes: the updater fetches the image, stops the tool, copies
its whole volume to the `backups` folder (the three latest copies are kept, as large as the
volume), makes the container again from the same settings (a Compose container stays one), and
waits until it is healthy. If the new
version does not start well, the previous one is started again and the console says so, with the
name of the backup. **The database is not restored by itself**: the new version may have changed it,
and the backup is yours to use. The updater is not updated by this button: run
`docker compose pull updater && docker compose up -d updater` from time to time.

## Back up

`nocode-data` is the only thing to back up: the database, the repositories (the only copy of the
code of a project without a remote), the certificates and the secrets. With the tool stopped, and
without what it can make again:

```bash
docker stop nocode
docker run --rm -v nocode-data:/data -v "$PWD":/backup debian:trixie-slim \
  tar czf /backup/nocode-data.tar.gz \
  --exclude='./workspaces/*/work' --exclude='./workspaces/*/.pnpm-store' \
  --exclude='./workspaces/*/.cache' --exclude='./workspaces/*/.local' -C /data .
docker start nocode
```

To restore it, on an empty volume, with the tool stopped:

```bash
docker run --rm -v nocode-data:/data -v "$PWD":/backup debian:trixie-slim \
  tar xzpf /backup/nocode-data.tar.gz --numeric-owner -C /data
```

The backup holds your secrets: keep it where you would keep passwords. If you only copy the
database, also copy `/data/secrets.json`, without which no saved key can be opened again:

```bash
docker exec nocode cat /data/secrets.json
```
