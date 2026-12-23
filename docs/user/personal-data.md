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
| Backups made by the update button: the whole `/data`                                       | The three latest       | A deleted account stays in them until they are replaced |

The session cookie is the only one, and the tool needs it to work.

## What the applications keep

- **Your tables**: what your application writes stays until it, or you, deletes it.
- **Runs and events**: what a workflow received and gave is deleted 90 days after the run is over.
  `RUN_RETENTION_DAYS`, a variable of each API, changes the duration; `0` keeps everything. A run
  that is not over is never deleted, nor an event sent since the oldest of them started
  or since a failed run still kept, which can be retried. Applications
  that share a database should say the same duration: the shortest one holds. The statistics of the
  console go no further back.
- **Problems of route calls**: the same duration. They keep the status and the message of the error, which may quote what the caller sent.
- **Idempotency keys**: the answer of a call that sends one is kept 24 hours, to give it again. A key
  whose run has been deleted can start a new one.
- **Accounts of the sign-in extensions**: their rows are in your tables. Delete one in the
  [database page](tables.md).
- **Logs**: what your application writes there, kept as its host is set.

## Where data goes

The tool calls GitHub (to see whether a newer version is out, which `UPDATE_CHECK=off` stops, to read
extensions, profile images, and the sign-in with GitHub when you set it up), your remote repository,
your environments, and the registries your packages and languages come from.

An assistant connected [by MCP](ai-assistants.md) can read rows, runs and logs: what it reads goes to
whoever provides that assistant.
