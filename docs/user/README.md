# User guide

For people who build applications with the tool. You need no knowledge of its own code.

## Where to start

| You want to…                   | Read                                         |
| ------------------------------ | -------------------------------------------- |
| Go from nothing to a workflow  | [Your first project](first-project.md)       |
| Know steps, waits and failures | [Workflows](workflows.md)                    |
| Deploy your application        | [Environments](environments.md)              |
| Work on the code yourself      | [Working on the code yourself](your-code.md) |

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

This guide is also in the tool: **Guide**, at the bottom of the sidebar. The **?** at the top of a
page opens the section about it. On a page of the guide, press `/` to search it.

In the menu of your name, at the bottom of the sidebar:

| Entry           | What it holds                                                                                                                                         |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Preferences** | Language, theme, density and dates, kept in your browser. At first the console speaks your browser's language (English or French), otherwise English  |
| **Account**     | Image, name, email address, password, passkeys, GitHub account (where offered), signed-in devices, API keys, history of the account, and its deletion |
| Shortcuts       | The list of keyboard shortcuts, also under `?`. `Ctrl K` goes anywhere                                                                                |
| **Sign out**    | Ends your session                                                                                                                                     |

Changing your password or your address, or deleting your account, asks your current password again.
Forgot your password? Ask an admin: in **People** they make a link that works once, for an hour.
