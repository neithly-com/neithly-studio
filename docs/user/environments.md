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

Nothing deploys it for you: when its branch moves on, the monitoring page of the environment says that
the commit it runs is not the head of the branch yet, and you deploy again with your host. Dev is the
only one that follows its branch by itself.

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

## Events

**Events** lists the events of an environment: what emits each, what it starts and what waits for it.
Search by name, keep only the events that start nothing, that nothing emits or that something
awaits, and click a name to read it in a panel beside the list, each workflow a link to its page.
The **Flow** page opens the same panel when you click an event.

## The Flow

**Flow** draws how the workflows of an environment join, as each API describes itself. **Graph**,
the view it opens on, lays them on a canvas from left to right: what starts each workflow (a route,
a schedule, an event from outside), the workflow, the events it emits, and the workflows they start.
A dashed line goes from an event to a workflow that waits for it, and says « unblocks the wait » when
you point at one of them. Drag the background to move around, zoom with − and + (or the keys `-`,
`+` and `0` once the canvas has the focus), and **Fit** shows the whole width. Click a workflow or
an event to read it in a panel beside; a start opens its workflow. The filter outlines what it finds
and greys the rest; an application chosen greys the others. **Chains** shows the same as one line
per chain, grouped by the API it begins in, each chain folded on its own.

## Variables the environment lacks

Each API lists the variables it expects in its `.env.example`. A line with a value (`STRIPE_KEY=sk_test_…`) is
a variable the environment must set; a line with no value (`ADMIN_API_KEY=`) is optional.

Some are expected although their line has no value: the secrets of a module (`BASIC_AUTH_SECRET`), the
variables of a module that have no default, and `API_KEY` once a route of the application asks the key.
A variable of a module written with its default is optional.

When an API of an environment has no value for some of them, its dashboard says which, by name, in a
**Variables** section. The tool reads the `.env.example` of the branch the environment runs, and each API
answers with the names it lacks. **The tool never reads, keeps or shows a value**: set them where the
environment is hosted. The section disappears once nothing is missing.

It says nothing when the environment cannot tell: an API of an old version (see the table below), or one
that does not respond.

## Checking your code

`nocode check` reads the code of your working tree as the editor does and lists its problems, one per
line with its file and line. It needs no network and no key, and changes nothing.

```bash
pnpm nocode check
```

Errors (a workflow declared twice, say) make it exit with 1; warnings are shown and do not fail it. It
exits with 2 if the folder cannot be read. `--json` prints the same as JSON, for a CI, and `--root
<folder>` reads another folder than the current one.

## Checking an environment before you deploy

`nocode check --env <environment>` compares the code you are about to deploy with what runs there. It
reads your working tree and the admin API of the environment, and changes nothing.

Say where the environment runs in `nocode.json`, at the root of the repository: the address of each
application of `apps/`. It holds no key.

```json
{
  "environments": {
    "staging": {
      "applications": {
        "api": "https://api.staging.example.com",
        "billing": "https://billing.staging.example.com"
      }
    }
  }
}
```

The admin key of the environment (`ADMIN_API_KEY`) goes in the variable `NOCODE_KEY_<NAME>`, here
`NOCODE_KEY_STAGING`. Then, from the tool's repository:

```bash
NOCODE_KEY_STAGING=… pnpm nocode check --env staging
```

It says, for each application, the variables its `.env.example` expects that the environment has no
value for (by name only, as on the dashboard), and the unfinished runs that a deployment would leave
**blocked · version missing**: runs of a version of a workflow whose code is no longer in `apps/`.
Keep that version beside the new one, as the editor does, or cancel those runs first. Runs already
blocked are listed too, and do not fail the check.

| Exit code | Means                                                                                                      |
| --------- | ---------------------------------------------------------------------------------------------------------- |
| 0         | Nothing in the way of a deployment                                                                         |
| 1         | A deployment would break something: variables missing, or runs left without their code                     |
| 2         | Something could not be checked (an application does not answer, or is too old), or the command was misused |

`--json` prints the same as JSON, for a CI. `--root <folder>` reads another folder than the current one.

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
a refused key is not mended in the settings: the desktop application gives it, on the dashboard.

Under an offline or unreadable state, the card gives the cause:

| Cause             | Look at                                                                                 |
| ----------------- | --------------------------------------------------------------------------------------- |
| No answer         | The address, the firewall, whether the application runs                                 |
| Key refused       | `ADMIN_API_KEY` differs between the application and the tool                            |
| Admin closed      | The application has no `ADMIN_API_KEY`                                                  |
| Address blocked   | `ENVIRONMENT_ADDRESSES` of the tool forbids it                                          |
| Other application | Two addresses are swapped                                                               |
| Old version       | [Update the code of the tool](projects.md#updating-the-code-of-the-tool) in the project |
