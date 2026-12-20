# Environments

| Environment    | Where it runs          | Branch    | Who deploys it           |
| -------------- | ---------------------- | --------- | ------------------------ |
| **Local**      | Your machine           | `dev`     | You, with `pnpm dev`     |
| **Dev**        | The server of the tool | `dev`     | The tool, at each commit |
| **Staging**    | The host you choose    | `staging` | You                      |
| **Production** | The host you choose    | `main`    | You                      |

## Local

Until Local is linked, its dashboard shows only **Link your local project**, centred, and its three numbered
steps: start the project on your machine, allow this site to read it, paste the key. Its other
pages say that it is not linked yet, with the way to its dashboard. Get the code
(clone the remote, or download it), then follow [your code](your-code.md#run-it). On the page of
Local, paste the `ADMIN_API_KEY` of `apps/api/.env`. Your browser reads your machine
directly: neither the key nor the data goes through the server of the tool. The browser asks once
for access to the local network.

## Dev

The tool builds the `dev` branch and runs each API with a database of its own. Its page gives the
deployed commit, the state of each application and its logs. When a build fails, the previous code
keeps running.

An API of Dev may take 1 GB of memory at most. Over it, the tool stops the API and starts it again,
and the page says so. A step that fills the memory three times in a row fails.

Dev holds test data: the test mode can reset it.

### When a migration blocks Dev

| The tool says                                    | What to do                                                                                                                                                                                                                                                                                   |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Migration refused**                            | The tool cannot tell whether a column was renamed, or deleted and created. Answer, then **Write the migration**                                                                                                                                                                              |
| **Migrations in conflict**                       | Two merged branches changed the same thing in the tables. **Repair the migrations** puts them one after the other, in a commit: their SQL does not change                                                                                                                                    |
| The deployment failed at **Database migrations** | The rows of Dev refuse a migration. Repair them and deploy again, or choose **Remove this migration…**: the tool deletes it from the branch, with those after it. Dev applied none of them, so its data does not change. Put the table back as it was first, or the next migration fails too |

A migration that another environment may have applied is never removed.

While a migration is missing, Dev keeps the previous code: the new code would look for tables or
columns that its database does not have. The dashboard of Dev says so, and **Deploy anyway** runs the
new code all the same.

## Staging and Production

The tool does not host them: it reads them. To add one:

1. Deploy the branch with the host of your choice. Each API needs its own PostgreSQL and Valkey, or
   shares those of the project, and the variables of its `.env.example`.
2. Give every API of the environment the same `ADMIN_API_KEY`: a random value of 32 characters or
   more. `openssl rand -hex 32` makes one.
3. In the tool, create the environment, with the address of each application and that key. The
   connections are tested before saving.

Mark it as **protected**. Its branch becomes read-only in the editor, and each action on its runs
asks you to type its name.

A key only goes to the address it was given for: change the address, and the tool asks for the key
again.

### An application the tool does not reach

An application may run where the tool cannot reach it: an internal API, such as notifications for
the team, on another server, with no public address. In the settings of the environment, turn off
**Connected to the tool** for it, and give its address.

The tool then sends it nothing: no connection test, no key, no error. It has no console. It shows in
the navigation bar only, and a click gives its kind, its address, the branch and the environment.
Turn the switch on again to give it back its console: its address then needs the key of the
environment.

Dev is deployed by the tool, on its own server: its applications are always connected.

## Variables the environment lacks

Each API lists the variables it expects in its `.env.example`. A line with a value (`STRIPE_KEY=sk_test_…`) is
a variable the environment must set; a line with no value (`ADMIN_API_KEY=`) is optional.

When an API of an environment has no value for some of them, its dashboard says which, by name, in a
**Variables** section. The tool reads the `.env.example` of the branch the environment runs, and each API
answers with the names it lacks. **The tool never reads, keeps or shows a value**: set them where the
environment is hosted. The section disappears once nothing is missing.

It says nothing when the environment cannot tell: an API of an old version (see the table below), or one
that does not respond.

## When an environment does not respond

| The tool says     | Look at                                                                                 |
| ----------------- | --------------------------------------------------------------------------------------- |
| Unreachable       | The address, the firewall, whether the application runs                                 |
| Key refused       | `ADMIN_API_KEY` differs between the application and the tool                            |
| Admin closed      | The application has no `ADMIN_API_KEY`                                                  |
| Address blocked   | `ENVIRONMENT_ADDRESSES` of the tool forbids it                                          |
| Other application | Two addresses are swapped                                                               |
| Old version       | [Update the code of the tool](projects.md#updating-the-code-of-the-tool) in the project |
