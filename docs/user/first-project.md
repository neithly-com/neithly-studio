# Your first project

This page makes a project, adds a workflow to it and runs it. The tool must be
[installed](installation.md).

## 1. Create the project

Only an admin creates a project; the others see those an admin gives them.

1. On the home page, choose **New project**, right of the search (or the last card, **Create a
   project**), and give it a name that no other project has.
2. Keep **Start from scratch**. The tool writes a starter repository on its own server. You can link
   it to GitHub or another host now, or later in the project settings.
3. Choose **Create the project**.

The project starts with its core only: no application, no database. The first start reads the
project, and the editor opens when it is done. Its home offers **New application**, which brings
what an API needs; the database and the workflows come with the first table or workflow.
The window that creates it says what it also adds; those files are drafts too, committed with yours.

You now have a `main` branch, a `dev` branch where you work, a `staging` branch for the environment of that name, and two environments that follow `dev`:
Local, on your machine, and Dev, which the tool runs.

## 2. Add a workflow

A workflow runs in an API. In a project that has none yet, choose **New workflow** from the root:
the window asks the name and the folder of the API too, and creates both, the route behind the key.

1. In the explorer, go to `apps/api/src`, right-click the folder and choose **New workflow**.
2. Name it, choose **HTTP request** as its trigger, with the method `POST` and a path such as
   `/hello`. In a project that has the key of the API, **Access** says who may call it: the
   key (the default), a [signed-in user](access.md) or anyone; the **Settings** tab of the workflow changes it later.
3. Choose **Create**. The workflow opens as a flowchart.
4. Use a **+** on the flowchart to add a node: a code step, a condition, a sleep, an HTTP call…
   Select a node to change it in the drawer.

Switch to **Stack** or **Code** whenever you like: the three show the same file.

## 3. Commit

Everything so far is a draft. Open **Changes**, read the differences, write a message and commit.
The tool checks the types, the lint and the build, writes a migration if you changed a table, then
deploys Dev again.

## 4. Run it

Choose **Open the test mode** at the top of the editor, then Dev. Pick your workflow, fill in the request and
send it. The answer shows under the request. For a route, **Add a header** sends headers of your own.
The test mode says which commit Dev runs, or that it is deploying; when its branch has moved past
that commit, it says so, with **Redeploy**. A run you open shows what it was given, and what it gave or why
it failed.

A workflow that responds in the request leaves no run. To see a durable run, create a workflow
started by an **event**, then emit that event from the test mode: the run shows step by step, and
you can move time forward instead of waiting for a sleep. Drag the left edge of the panel on the right
to widen it: the width is kept. The runs, the events and the logs share one block below: drag its top
edge to make it taller.

## Next

- [The editor](editor.md)
- [Workflows](workflows.md)
- [Put it in production](environments.md#staging-and-production)
