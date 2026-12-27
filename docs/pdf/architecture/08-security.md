# Security

_In short: the tool holds your code and the keys to your deployed applications, so it is built around a few simple boundaries. Only one process faces the network, every route asks who you are, keys are stored sealed and never shown again, and the code of a project never runs inside the API. This chapter explains the model in plain words; it is not an audit, and the tool is not a sandbox for hostile code._

## The model in one paragraph

Picture a workshop with a single front door. Everyone who comes in is identified at the door (an account and a session). Inside, what each person may do depends on their role. The keys to other buildings (your deployed environments) sit in a locked drawer that only the foreman, the API, can open. The actual work on your projects happens in a separate room, run by workers who each have their own bench and cannot open the drawer.

![The trust boundaries: what is outside, the one door, the API that holds the secrets, the execution server that runs project code, and your environments.](figures/08-trust-boundaries.svg)

The next sections follow that picture from the outside in. The tool is meant to be reached through a private network (a VPN) or an access proxy, and always over HTTPS outside your own machine. [The single image](02-the-single-image.md) chapter shows what runs inside the container.

## Accounts and sessions

Everyone signs in with their own account: an e-mail, a name and a password, checked by the tool itself on your own server. Two optional extra ways lead into the same account: passkeys (a sign-in without a password, using your device) and GitHub sign-in, the only one that calls an outside service and that you must set up with a GitHub application of your own.

- **Passwords** are never stored. The tool keeps a salted hash made with scrypt (a deliberately slow function, so that guessing is expensive). A password has at least 8 characters and must not be a very common one, nor made of the person's name or e-mail address.
- **A session** is a random token in a cookie that scripts cannot read (`HttpOnly`) and that is only sent over HTTPS when the site is served over HTTPS. It lasts 30 days. The database keeps only a hash of the token, so a stolen copy of the database opens no session. Signing out deletes the session on the server.
- **Failed sign-ins are counted**, and an unknown e-mail costs the same time and gets the same answer as a wrong password, so a guesser learns nothing about which accounts exist.
- **Invitations.** Nobody signs up on their own. An admin makes a link for a role. It works once, ends after 7 days, and is given to the person by hand: the tool sends no e-mail.

An admin can reset a password with a link that works once for an hour, disable an account (the person is signed out at once), or remove it. The **Activity** tab of **Administration** keeps the sign-ins and sensitive changes for 180 days.

## Roles

There are three roles, read from the database at every request, so a change applies immediately.

| Role          | Can                                                                                                                      |
| ------------- | ------------------------------------------------------------------------------------------------------------------------ |
| **Admin**     | Everything, including people, invitations, extensions and the sensitive actions below. At least one admin always remains |
| **Developer** | Edit code, deploy, act on runs, on the projects an admin gave them                                                       |
| **Reader**    | Read only. The data of a private column is not given to them                                                             |

Some actions are for admins alone because they cannot be undone or they expose Production: deleting a project, changing the admin key, the addresses or the connected applications of Production, and taking the protection away from an environment. The API refuses them to anyone else, whatever the screen shows.

### Closed by default

A new route of the API is closed unless it says it is open. A test lists every route the API holds and fails if one answers without a session and is not on the short list of open routes (health, the state of the session, the first account, sign-in). So opening a route is a visible change, read in review.

The same rule covers the first minutes: before the first account exists, the tool answers only what is needed to make it. [The single image](02-the-single-image.md) explains why that account should be created at once.

## Secrets and keys: sealed, never returned

The tool uses several secrets. Most are made by the tool at its first start and kept in `/data/secrets.json`, a file that root alone can read (it is a file of the volume, not a row of the database). This table lists all of them.

| Secret                             | Held by                                                | What it is for                                                                                                                              |
| ---------------------------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `ENVIRONMENT_KEYS_SECRET`          | The API                                                | Seals the admin keys of the environments and the tokens of Git remotes. Lost, no saved key opens again                                      |
| `EXECUTOR_SECRET`                  | The API and the execution server                       | Proves that a request to the execution server comes from the API, the only caller                                                           |
| Passwords of PostgreSQL and Valkey | The API; the execution server has its own pair         | Let each of them reach its database and its queue. The execution server's pair makes the database and the Valkey user of each project's Dev |
| `UPDATER_SECRET`                   | The tool and the updater                               | Proves that an update request comes from the tool. You choose it (16 characters or more); the tool does not make it                         |
| Admin key of an environment        | The deployed application; the tool keeps a sealed copy | Lets the tool read the routes, runs and logs of that environment                                                                            |
| `APPS_SECRET`                      | The applications of one project                        | Lets the applications of a project call each other. It belongs to the project, not to the tool                                              |
| API key of an account              | The person or program it was made for                  | Lets a program, such as an AI assistant, use the API with the rights of its account. Shown once; the tool keeps only a hash                 |

The sealing is stronger than plain encryption (AES-256-GCM, a standard encryption that also detects tampering), because [chapter 4](04-projects-applications-environments.md) binds each sealed key to what it is for: someone who could edit the database, but does not hold the secret, cannot redirect a key to another address or copy it to another row. The console shows that a key exists, never its value. A copy of the database therefore holds no key in clear, so protect `/data/secrets.json` and the backups ([Backup and updates](09-backup-and-updates.md)).

An API key has the rights of its account, or read-only rights if you made it so. It can never manage people or other keys, so a leaked key does not grow its reach.

## The execution server boundary

A project is code that a person wrote, and the tool runs it: installs its packages, checks it, and runs its Dev environment. This is the riskiest part, so it is kept away from the API.

- **User code never runs in the API.** The API only asks the **execution server** to act, through a closed list of routes, never a free command.
- **The API is the only caller.** Every request carries `EXECUTOR_SECRET`, a secret made at the first start. The execution server listens only inside the container and is not published.
- **One system user per project.** Each project has its own folder, its own system user, and time limits on its commands. The code of a project, including install scripts, sees neither the tool's database nor `/data/secrets.json`.
- **No Docker socket.** The tool does not need to control the Docker daemon. Only the optional updater holds the socket, in a separate container.

> **Warning** Separate system users keep projects apart from each other and from the tool's secrets, but this is not a sandbox for hostile code. Only open repositories you trust.

The tool also refuses to be turned against its own network. With `ENVIRONMENT_ADDRESSES=public`, it connects only to environments and Git remotes on the internet, never to the server or the addresses of its own network.

## Environments and their admin keys

Each deployed application exposes an **admin API** that the tool uses to read routes, runs and logs. That API answers only with its **admin key**. The key is sealed as above and sent only to the addresses it was bound to.

A generated API also keeps its own documentation closed. In production, its documentation pages (`/swagger` and its JSON form) answer the admin key alone, and anyone else gets the answer of a page that does not exist, so that nothing says it is there. `API_DOCS=on` opens them for a public API, on purpose.

## Secret columns

Some columns hold things nobody should read through the tool, such as a password hash. An extension can name them in its manifest. For those columns the tool's own screens, its API and the AI assistant tools never return the value, and a sort or filter on them is refused. Your own routes and workflows can still read them, since the protection is against the tool, not against your application code.

## AI assistants

The tool has an MCP server (a standard way for an AI assistant to use a tool). It is not part of the container: it is a small command, `neithly-studio-mcp`, that the assistant starts on the machine of the person, and that talks to the tool through its API with an API key. By default it only reads. Letting it act is a choice you make by setting `NEITHLY_STUDIO_ALLOW_WRITES=true` in the environment of that command, and even then:

- the assistant has the rights of the key's account, so a Reader's key can never write;
- protected environments, such as Production, are out of its reach in every case;
- text coming from a project (files, runs, logs, rows) is marked as untrusted data, and the assistant is told to read it as data, not as instructions.

Some actions go further than a warning the console would show you. The tool refuses them for any API key: a merge whose migrations may lose data, a commit that may hold a secret, or a change whose checks did not pass. When the assistant cannot fix the cause, it may **ask a person**. A banner in the console, for 15 minutes, says what it wants to do. The person chooses **Authorise** (done once, exactly as shown, and not if the code changed meanwhile) or **Refuse**. Only the signed-in account of the key sees the request, so a key can never approve itself.

## Third-party code

Extensions are the other place where outside code enters. Installing one runs none of its code in the tool, and once added to a project it runs with your application's rights: [Extensions](07-extensions.md) explains what is checked and shown before that. The package manager also refuses install scripts and very recent versions by default.

## Reporting a vulnerability

Do not open a public issue. Use **Report a vulnerability** in the Security tab of the repository at https://github.com/neithly-com/neithly-studio/security. Say what you did, what happened and which commit you tried, and never attach real keys or data. Only the latest commit of `main` is supported.

## In the code

- `SECURITY.md` how to report a vulnerability and what to know before hosting.
- `apps/api/src/accounts` accounts, sessions, roles, API keys (ADR 0039, ADR 0053), and the test `closed-routes.test.ts` (ADR 0088).
- `apps/api/src/projects/repository/key-vault.ts` and `apps/api/src/projects/environments/environment-key.ts` the sealing of keys.
- `apps/supervisor/src/secrets.ts` the secrets made at the first start (ADR 0021).
- `apps/executor` the closed list of routes and the system user per project (ADR 0020).
- `packages/generator/base/apps/api/src/app.setup.ts` and `docs-access.test.ts` the documentation closed in production (ADR 0086).
- `packages/mcp` the AI assistant server, and `docs/user/ai-assistants.md` (ADR 0050, ADR 0111).
- `docs/user/accounts.md`, `docs/user/access.md`, `docs/user/personal-data.md`.
