# Personal data

What the tool and the applications it generates keep about people, for how long, and how to remove
it. Whoever installs the tool, or deploys an application, is responsible for that data, under the
GDPR in particular. The author of the tool receives none of it.

## What the tool keeps

| Data                                                                                       | How long               | How it goes                                             |
| ------------------------------------------------------------------------------------------ | ---------------------- | ------------------------------------------------------- |
| Accounts: email, name, password (hashed), image, linked GitHub account, passkeys, API keys | As long as the account | With the account, deleted by its owner or an admin      |
| Sessions: the browser and its last use                                                     | 30 days                | Expired ones are deleted at a later sign-in             |
| Security log: email, what was done, browser                                                | 180 days               | It keeps the email of a deleted account until then      |
| Commits: the name and email of the account                                                 | For ever               | They stay in git and on the remote repository           |
| Logs of the containers: method and path; an error message may name an email                | As Docker is set       | See [Installation](installation.md) to rotate them      |
| Backups made by the update button: `/data`, without the packages of the projects           | The three latest       | A deleted account stays in them until they are replaced |

Two cookies, both needed for the tool to work: the session cookie, and a cookie that tells the tool this browser has signed in to an account before (a year, one per account; it holds a hash, not a password), so that someone failing to sign in as you cannot keep you out.

## What the applications keep

| Data                                 | How long                                   | Notes                                                                                                                |
| ------------------------------------ | ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| Your tables                          | Until your application, or you, deletes it |                                                                                                                      |
| Runs and events                      | 90 days after the run is over              | `RUN_RETENTION_DAYS`, a variable of each API, changes it; `0` keeps everything                                       |
| Problems of route calls              | The same duration                          | They keep the status and the message of the error, which may quote what the caller sent                              |
| Idempotency keys                     | 24 hours                                   | The answer of the call, to give it again. A key whose run was deleted can start a new one                            |
| Accounts of sign-in extensions       | As long as their rows                      | Delete one in the [database page](tables.md)                                                                         |
| Roles and groups given by extensions | As long as the row of the person           | Deleted with their row in the table of people                                                                        |
| People who signed in (`auth_users`)  | As long as their row                       | Delete it in the [database page](tables.md), besides their account, or it [comes back](access.md) at their next call |
| Logs                                 | As the host of the application is set      |                                                                                                                      |

A run that is not over is never deleted, nor an event sent since the oldest of them started, or since a failed run still kept (which can be retried). Applications that share a database should set the same duration: the shortest one holds. The statistics of the console go no further back.

## Where data goes

The tool calls GitHub (to see whether a newer version is out, which `UPDATE_CHECK=off` stops, to read
extensions, profile images, and the sign-in with GitHub when you set it up), your remote repository,
your environments, and the registries your packages and languages come from.

On your computer, the Turborepo that runs the tasks of a generated project sends anonymous usage
data to Vercel. `TURBO_TELEMETRY_DISABLED=1` stops it.

An assistant connected [by MCP](ai-assistants.md) can read rows, runs and logs: what it reads goes to
whoever provides that assistant.
