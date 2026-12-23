# Environments

| Environment    | Where it runs          | Branch    | Who deploys it           |
| -------------- | ---------------------- | --------- | ------------------------ |
| **Local**      | Your machine           | `dev`     | You, with `pnpm dev`     |
| **Dev**        | The server of the tool | `dev`     | The tool, at each commit |
| **Staging**    | The host you choose    | `staging` | You                      |
| **Production** | The host you choose    | `main`    | You                      |

## Local

Local is the project on your computer. It runs in the [desktop application](installation.md#the-desktop-application) only: in a browser its environment is greyed (its tooltip says why), no badge speaks of it in the top bar, and its pages say so. In the application, a badge in the top bar says when Local is not linked.

In the application, open the editor of the project: the first time, it asks for the folder of the clone of the project on your computer (clone the remote, or download the code, and choose that folder). Then, on the dashboard of Local, **Start Local**: the application runs `pnpm install` and `pnpm bootstrap` in a fresh clone, starts the database if the project has one (Docker must be running), then `pnpm dev`, and links the console with the key it finds in `apps/api/.env`. Nothing is pasted. The state is shown there (preparing, running, failed, with what the commands wrote), **Stop Local** ends it, and quitting the application ends it too. The database containers keep running.

The console reads Local directly: neither the key nor the data goes through the server of the tool.

Local is your own machine. Each person of a project runs their own Local, with their own key kept
in their browser: what one person does there does not touch the others, and linking yours does not
change theirs. Edit the code in the tool, or in VS Code or any other IDE on your clone: both work on
the same files. Save and commit as you do with git, then push your branch; the tool shows what you
pushed on the repository like any other change.

## Dev

The tool builds the `dev` branch and runs each API with a database of its own. Its page gives the
deployed commit, the state of each application and its logs. When a build fails, the previous code
keeps running.

When a deployment of Dev fails, its card shows the error line of the failed step under the message,
when the log has one. **See the details** opens the whole log. It does the same when the commit Dev
runs failed its checks.

An API of Dev may take 1 GB of memory at most. Over it, the tool stops the API and starts it again,
and the page says so. A step that fills the memory three times in a row fails.

An API of Dev has no address of its own: it is callable from the tool only, with the test mode of the
editor. **Documentation**, on the page of the API, opens its routes in a page of the tool, for the
people signed in. To let another program or a site call your API, deploy it as
[Staging](environments.md#staging-and-production).

Dev holds test data: the test mode can reset it.

A project has a single Dev, shared by everyone who edits it: the server runs one copy of the
project, not one per person. What one person deploys to Dev is what the others see there. To try
something on your own, use your Local.

### Variables of Dev

Code that reads a variable of its own, such as `CARRIER_URL`, gets it from **Variables** in the
settings of Dev. The card lists what the code expects, says what is missing and which workflows read
it, and **Add a variable** gives any other one. **Save** deploys Dev again with the new values.

A value is never shown again: replace it or remove it. The tool makes some variables itself
(`API_KEY`, `DATABASE_URL`, the secrets of modules) and refuses those it sets. Staging and Production
get their variables from your host.

### Start again from an empty database

In the settings of Dev, **Reset** empties its database: the rows of the tables, the runs and the
events. The dialog says how many rows go, and asks you to type the name of the environment. Tables
and code do not change, and the test data of the project is written again. A protected environment is
not reset.

### When a migration blocks Dev

| The tool says                                    | What to do                                                                                                                                                                                                                                                                                   |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Migration refused**                            | The tool cannot tell whether a column was renamed, or deleted and created. Answer, then **Write the migration**                                                                                                                                                                              |
| **Migrations in conflict**                       | Two merged branches changed the same thing in the tables. **Repair the migrations** puts them one after the other, in a commit: their SQL does not change                                                                                                                                    |
| The deployment failed at **Database migrations** | The rows of Dev refuse a migration. Repair them and deploy again, or choose **Remove this migration…**: the tool deletes it from the branch, with those after it. Dev applied none of them, so its data does not change. Put the table back as it was first, or the next migration fails too |

A migration that another environment may have applied is never removed.

**Fix the migration** is the page that answers a refusal of the rows. It tries the migrations Dev has not applied on its own rows, in a transaction that is always undone, so nothing of Dev changes, and lists every column Dev would refuse at once: a required column added to rows that have no value, a foreign key that some rows break, a type the values cannot become. It locks the tables of Dev for a few seconds at most, and says that Dev is busy if it cannot. For each column you choose:

- **Give a value**: the rows that are there take it, typed for the type of the column (a date, a number, a yes or no, one value of a list). It is written in the SQL of the migration, and the column keeps no default. Staging and Production run the same SQL on their own rows.
- **Make optional**: the column accepts an empty value. On a foreign key, the rows that name nothing are emptied: the page says how many lose their value, and it is never the choice made for you.
- **Undo this change**: the column goes back as the last version Dev ran had it, or goes if Dev never had it. The other changes of its table stay.

**Undo the migration** puts every table back as that version had it and removes the migrations Dev has not applied. Nothing is applied until you merge: the choices are written on the branch you merge, in a commit, and the tool writes the migration again. A migration written by hand, or that holds a statement a transaction cannot hold, is not tried: the page says so and runs nothing.

While a migration is missing, Dev keeps the previous code: the new code would look for tables or
columns that its database does not have. The dashboard of Dev says so, and **Deploy anyway** runs the
new code all the same.

## Staging and Production

The tool does not host them: it reads them. To add one:

1. Deploy the branch with the host of your choice. Each API needs its own PostgreSQL and Valkey, or
   shares those of the project, and the variables of its `.env.example`. Without the Dockerfile of
   the project, also set `NODE_ENV=production`: it closes what is meant for development.
2. Give every API of the environment the same `ADMIN_API_KEY`: a random value of 32 characters or
   more. `openssl rand -hex 32` makes one. Keep it like the password of the database: whoever has it
   reads the data, and can give any [role](access.md#roles).
3. In the tool, create the environment, with the address of each application and that key. The
   connections are tested before saving.

In production, the documentation of an API (`/docs`, `/docs-json`, `/docs-yaml`) answers the admin key
alone, and anyone else is told the page does not exist. The tool reads the routes of the environment
with that key. To open it to anyone, for a public API, set `API_DOCS=on`. An API generated before this
keeps answering anyone, and the tool still reads it.

Nothing deploys it for you: when its branch moves on, the monitoring page of the environment says that
the commit it runs is not the head of the branch yet, and you deploy again with your host. Dev is the
only one that follows its branch by itself.

Mark it as **protected**. Its branch becomes read-only in the editor, and each action on its runs
asks you to type its name, as does removing an application from it. Only an admin takes the protection
away or changes the branch of a protected environment. Only an admin changes the addresses, the key
and the connected applications of Production, or removes from the project an application it deploys.

When the address of an application is already that of another environment, the settings say so: both
would read the same data.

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

## When an environment does not respond

When no application of an environment answers, each of its pages shows one card under its title. The
same word and icon name the state everywhere: the badge of the environment, the project page and the
list of projects.

| State          | What it means                                        | On the card                              |
| -------------- | ---------------------------------------------------- | ---------------------------------------- |
| Deploying      | The code of Dev is being deployed                    | The pages fill once it answers           |
| Offline        | The tool cannot reach the application                | **Try again**, and the deployment of Dev |
| Unreadable     | The application answers, but the tool cannot read it | The settings, or the deployment of Dev   |
| No application | No application is connected, or deployed             | The settings, or the editor              |

With web applications alone, which have no API, a page that reads the APIs says so instead. In Local,
a refused key is not mended in the settings: the desktop application gives it, on the dashboard. On
Staging and Production, which you host yourself, the card with no application asks you to connect the
address and the admin key of yours, with a **Guide** button.

Under an offline or unreadable state, the card gives the cause:

| Cause             | Look at                                                                                 |
| ----------------- | --------------------------------------------------------------------------------------- |
| No answer         | The address, the firewall, whether the application runs                                 |
| Key refused       | `ADMIN_API_KEY` differs between the application and the tool                            |
| Admin closed      | The application has no `ADMIN_API_KEY`                                                  |
| Address blocked   | `ENVIRONMENT_ADDRESSES` of the tool forbids it                                          |
| Other application | Two addresses are swapped                                                               |
| Old version       | [Update the code of the tool](branches.md#updating-the-code-of-the-tool) in the project |
