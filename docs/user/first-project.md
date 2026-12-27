# Your first project

Make a project, add a workflow and run it. The tool must be [installed](installation.md).

## 1. Create the project

Only an admin creates a project; the others see those an admin gives them.

1. On the home page, choose **New project** (**Create a project** when there is none yet) and give it a name no other project has.
2. Keep **Start from scratch**: the tool writes a starter repository on its server. You can link it to GitHub or another host now or later.

![The new project page: start from scratch and give it a name](images/en/first-project-create.webp)

The project starts empty: no application, no database. **New application** brings what an API needs; the database and the workflows come with the first table or workflow. Those files are drafts, committed with yours.

| You have                 | What it is                                                                       |
| ------------------------ | -------------------------------------------------------------------------------- |
| `main`, `dev`, `staging` | Three branches. You work on `dev`; `staging` is for the environment of that name |
| Local                    | An environment on your machine, which follows `dev`                              |
| Dev                      | An environment the tool runs, which follows `dev`                                |

## 2. Add a workflow

A workflow runs in an API. In a project with none yet, **New workflow** from the root also asks the name and the folder of the API, and creates both.

1. Choose **New workflow** in the **+** menu of the explorer (in an API that exists, right-click `apps/api/src`).
2. Name it, choose **HTTP request**, the method `POST` and a path such as `/hello`. **Access** says who may call it: the key of the API (the default), a [signed-in user](access.md) or anyone.
3. Choose **Create**: the workflow opens as a flowchart (the last view you chose is kept). Add nodes with a **+**.

**Stack** and **Code** show the same file.

![The workflow opened as a flowchart in the editor](images/en/first-project-editor.webp)

## 3. Commit

Everything so far is a draft. Open **Changes**, write a message and commit. The tool checks the types, the lint and the build, writes a migration if you changed a table, then deploys Dev.

![The commit window: the files, their changes and the message](images/en/first-project-commit.webp)

## 4. Run it

Choose **Open the test mode** at the top of the editor: it drives the environment shown in the sidebar, Dev here. Pick your workflow, fill in the request and send it; **Add a header** sends headers of your own with a route. **Redeploy** is offered when the branch has moved past the commit Dev runs.

![The test mode: a request sent and its answer](images/en/first-project-test-mode.webp)

A workflow that answers in the request leaves no run. To see one, create a workflow started by an **event** and emit the event from the test mode: the run shows step by step, and you can move time forward instead of waiting for a sleep.

## Next

- [The editor](editor.md)
- [Workflows](workflows.md)
- [Put it in production](environments.md#staging-and-production)
