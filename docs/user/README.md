# User guide

For people who build applications with the tool. No knowledge of its own code is needed.

1. [Installation](installation.md): run it, update it, back it up.
2. [Your first project](first-project.md): from an empty page to a running workflow.
3. [Projects and repositories](projects.md): applications, extensions, branches, remotes, merge
   requests.
4. [The editor](editor.md): workflows, tables, events, code and commits.
5. [Workflows](workflows.md): steps, waits, failures, versions.
6. [Environments](environments.md): Local, Dev, Staging and Production.
7. [Runs and monitoring](runs.md): find what happened, and act on it.
8. [Working on the code yourself](your-code.md): the repository, its commands, leaving the tool.
9. [Working with an AI assistant](ai-assistants.md): let an assistant read your projects.

## Words used

| Word            | Meaning                                                                              |
| --------------- | ------------------------------------------------------------------------------------ |
| **Project**     | One repository, with its applications and its environments                           |
| **Application** | A folder of `apps/`: an API, or a website                                            |
| **Environment** | A place where the project runs: Local, Dev, Staging, Production                      |
| **Workflow**    | A sequence of steps, started by an HTTP request or an event                          |
| **Run**         | One execution of a workflow                                                          |
| **Step**        | A part of a run that is recorded: once completed, it is never run again              |
| **Event**       | A fact with a name and a payload, such as `order.shipped`. It starts or resumes runs |
| **Draft**       | A change made in the editor and not committed yet                                    |

This guide is also in the tool: **Guide**, at the bottom of the sidebar, and the **?** at the top of
a page, which opens the section about it.

The language, the theme, the density and the dates are in **Preferences**, and stay in your browser.
**Account**, **Preferences**, the shortcuts and **Sign out** are in the menu of your name, at the
bottom of the sidebar.
Your account is in **Account**: your image, name, email address and password (each line has an **Edit** button that opens its form in place), your passkeys, your
GitHub account, the devices signed in (sign one out if you do not know it), your API keys, what
happened to the account, and a way to delete it. Changing the password, the address or deleting the
account asks your current password again.

If you forget your password, ask an admin: in **People** they make a link for you, which works once for
an hour. Open it and choose a new password.
Press `Ctrl K` to go anywhere, and `?` to see the keyboard shortcuts.
