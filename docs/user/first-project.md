# Your first project

Make a project, add a workflow and run it. The tool must be [installed](installation.md).

## 1. Create the project

Only an admin creates a project; the others see those an admin gives them.

1. On the home page, choose **New project** and give it a name no other project has.
2. Keep **Start from scratch**: the tool writes a starter repository on its server. You can link it to GitHub or another host now or later.
3. Choose **Create the project**.

The project starts empty: no application, no database. Its home offers **New application**, which brings what an API needs; the database and the workflows come with the first table or workflow. The window says what it adds; those files are drafts, committed with yours.

| You have                 | What it is                                                                       |
| ------------------------ | -------------------------------------------------------------------------------- |
| `main`, `dev`, `staging` | Three branches. You work on `dev`; `staging` is for the environment of that name |
| Local                    | An environment on your machine, which follows `dev`                              |
| Dev                      | An environment the tool runs, which follows `dev`                                |

## 2. Add a workflow

A workflow runs in an API. In a project with none yet, **New workflow** from the root also asks the name and the folder of the API, and creates both.

1. In the explorer, right-click `apps/api/src` and choose **New workflow**.
2. Name it, choose **HTTP request**, the method `POST` and a path such as `/hello`. **Access** says who may call it: the key of the API (the default), a [signed-in user](access.md) or anyone.
3. Choose **Create**: the workflow opens as a flowchart.
4. Add a node with a **+**: a code step, a condition, a sleep, an HTTP call… Select a node to change it.

**Stack** and **Code** show the same file.

## 3. Commit

Everything so far is a draft. Open **Changes**, read the differences, write a message and commit. The tool checks the types, the lint and the build, writes a migration if you changed a table, then deploys Dev.

## 4. Run it

Choose **Open the test mode** at the top of the editor: it drives the environment shown in the sidebar, Dev here. Pick your workflow, fill in the request and send it: the answer shows under the request.

| In the test mode  | What it does                                               |
| ----------------- | ---------------------------------------------------------- |
| **Add a header**  | Sends headers of your own with a route                     |
| The commit of Dev | Says which commit runs, or that it is deploying            |
| **Redeploy**      | Offered when the branch has moved past that commit         |
| A run             | Shows what it was given, and what it gave or why it failed |

A workflow that answers in the request leaves no run. To see one, create a workflow started by an **event** and emit the event from the test mode: the run shows step by step, and you can move time forward instead of waiting for a sleep.

## Next

- [The editor](editor.md)
- [Workflows](workflows.md)
- [Put it in production](environments.md#staging-and-production)
