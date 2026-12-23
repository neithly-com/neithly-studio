# Make your first project

In a few minutes: a project, a route that answers, and Dev running it. Only an admin creates a project.

## 1. Create the project

On the home page, choose **New project** (**Create a project** when there is none yet), name it, keep **Start from scratch**, then **Create the project**.

## 2. Add a workflow

Choose **New workflow**. Name it. In a project with no API yet, the window also asks **API name** and **API folder**: keep the ones proposed. Choose **HTTP request** with the method `POST` and the path `/hello`, then **Create**. It opens as a flowchart; **Flowchart**, **Stack** and **Code** change the view, and the editor keeps the last one you chose.

![The window that creates a workflow](../images/en/first-project-new-workflow.webp)

## 3. Commit

Open **Changes**, write a message and commit. The first commit holds the whole API the tool wrote: many files, as expected. The tool checks the code, then deploys Dev, which takes a minute or so.

## 4. Try it

Choose **Open the test mode**: it drives the environment shown in the sidebar, Dev here. Pick your workflow and send the request: the answer shows under it.

![The test mode: the request, then its answer](../images/en/first-project-test-mode.webp)

## Next

- [Protect a route with the key](protect-with-the-key.md)
- [Your first project, in detail](../first-project.md)
