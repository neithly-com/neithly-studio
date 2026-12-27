# User guide

For people who build applications with the tool. You need no knowledge of its own code.

## Where to start

- [Your first project](first-project.md): from an empty page to a running workflow.
- [Workflows](workflows.md): steps, waits, failures and versions.
- [Environments](environments.md): Local, Dev, Staging and Production.
- [Working on the code yourself](your-code.md): the repository, its commands, leaving the tool.

## Words used

| Word            | Meaning                                                                              |
| --------------- | ------------------------------------------------------------------------------------ |
| **Project**     | One repository, with its applications and its environments                           |
| **Application** | A folder of `apps/`: an API, or a website                                            |
| **Environment** | A place where the project runs: Local, Dev, Staging, Production                      |
| **Workflow**    | A sequence of steps, started by an HTTP request, an event or a schedule              |
| **Run**         | One execution of a workflow                                                          |
| **Step**        | A part of a run that is recorded: once completed, it is never run again              |
| **Event**       | A fact with a name and a payload, such as `order.shipped`. It starts or resumes runs |
| **Draft**       | A change made in the editor and not committed yet                                    |

`Ctrl K` goes anywhere (type the name of an environment to reach its pages, or of an application to open it), and `?` lists the keyboard shortcuts. On a page of the guide, `/` searches it.

Changing your password or your address, or deleting your account, asks your current password again.
Forgot your password? Ask an admin: in **Administration**, **People** they make a link that works once, for an hour.
