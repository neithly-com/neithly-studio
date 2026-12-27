# Overview

_In short: in Neithly Studio, you describe tables, routes and workflows in a web console, and the tool writes them as ordinary TypeScript code in a git repository. A few parts share the work: the console in the browser, an API, an execution server that runs your code, and the environments where your application runs. This chapter names them, gives six ideas that explain most design choices, and follows one application from nothing to production. Words in bold are defined where they first appear and again in the glossary at the end ([Glossary](10-glossary.md))._

## What the tool is

Neithly Studio is a self-hosted tool: you run it on your own server, and your data stays there. It lets you build the back end of an application, the part that stores data and does work, without starting from a blank file.

You work in a console, a web application that opens in your browser. It is no-code editing on top of real code: you click and draw, and what the tool saves is the same code a developer would have typed. In it, you add tables, declare routes (the addresses an application answers, such as `POST /orders`), and draw workflows. A **workflow** is a sequence of steps, such as "send an invoice, wait for the payment, send a receipt". It survives a crash or a restart, because each finished step is recorded and never runs again.

Nothing you draw is hidden in a database of the tool. The one exception is your unsaved edits, the drafts of step 2, which wait there until you commit. Each project is an ordinary **git repository** (the folder, with its history, that developers use to keep code): a **monorepo** (one repository holding several applications) written in TypeScript, with NestJS (a Node.js framework for servers) and PostgreSQL (a database). The tool's own source is a monorepo too, so the word has two uses in this manual: it says which one. You can open a project in your own editor, change it, and host it where you like. The tool is a way to see and edit that code, not a place that locks it in.

It is made for small teams who want a visual way to build and run backends, and who still want to read and own the code. This manual explains how the parts fit together; the user guide, in `docs/user`, covers the screens.

## Six ideas to keep in mind

Most of the choices in this manual follow from six ideas.

- **The repository is the truth.** The tool keeps no second description of a project. What it shows is read from the code, at a given commit (a saved state of the repository), with your unsaved changes on top.
- **An unknown form stays code.** The tool recognises a workflow, a table or an event by the end of a file name and by its shape. When it does not recognise something, it shows it as code and keeps it as it is. It never rewrites or guesses it.
- **PostgreSQL is the truth of the runs.** A **run** is one execution of a workflow. Its state lives in the database of the environment it runs in. Valkey (a fast in-memory store) and BullMQ (a job queue built on it) only wake the workflow engine up (chapter 6), so losing Valkey loses nothing.
- **The user's code never runs in the API.** The code of your projects runs in a separate part, the execution server, and each project runs as a system user of its own.
- **A project may be older than the tool.** A project made with an earlier version keeps working: the console asks it which version of its admin API (the small API every generated application exposes for the tool) it speaks, and asks only for what that version knows.
- **Secrets do not come back.** Keys and tokens are sealed, bound to the address they are for. No answer and no log holds one.

## The map of the parts

![The parts of the tool: the browser, the API, the execution server, PostgreSQL, the repositories, Dev, and the environments hosted elsewhere.](figures/01-map-of-the-parts.svg)

| Part                   | What it is                                                    | What it does                                                                                                                                                |
| ---------------------- | ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Console                | A React web application (React builds screens), in `apps/web` | What you see in the browser: the editor, the runs, the settings.                                                                                            |
| API                    | A NestJS server, in `apps/api`                                | The single door of the console. It knows the accounts, the projects and the environments, and it is the only part that writes to the tool's own PostgreSQL. |
| Execution server       | A second NestJS server, in `apps/executor`                    | Everything that touches code: git, installing packages, checks, running Dev, and the editor's language servers. Only the API may call it.                   |
| Repositories           | One git repository per project                                | The truth of each project, on the disk of the execution server. A remote at GitHub or another host is optional.                                             |
| Dev                    | The project's applications, run by the execution server       | A real copy of the application, redeployed at each commit, with a database of its own.                                                                      |
| Staging and Production | The same applications, hosted by you                          | The tool does not deploy them: it reads them.                                                                                                               |
| Local                  | The project on your own machine                               | Started and read by the desktop application, with its own key. A plain browser cannot read it.                                                              |

An **environment** is simply a place where a project runs. There are four: **Local** (your own machine), **Dev** (run by the tool, follows your commits), **Staging** (a rehearsal, hosted by you) and **Production** (the real one, hosted by you). Chapter 4 describes them. The supporting services (Valkey, Caddy) are in chapter 2, which also describes how the tool is packaged, and chapter 3 how its parts talk.

## From nothing to a running application

The story below follows one project from an empty page to production. At each step it says what you do and which part acts. The names of the parts are those of the map above.

![The six steps of the story, with the parts that act in each.](figures/01-story-timeline.svg)

### 1. Create the project

You open the console, choose **New project**, give it a name and keep **Start from scratch**. Only an administrator may do this; the first account made on a new tool is the administrator (chapter 8).

The console calls the API, which first records the project and its four environments in PostgreSQL. The console then asks it to make the repository. The API has the execution server create an empty git repository, gets the starter files from the generator (a package that turns a definition into a whole monorepo), and has the execution server commit them on `main`. The execution server then creates the `dev` and `staging` branches. You work on `dev`.

The project starts empty: no application and no database yet. Those come with your first additions.

### 2. Build as drafts

You add an application, then a table, a route and a workflow. An **application** is one folder of `apps/`, for example a NestJS API. A **table** is a table of the database, described in the console. A **workflow** is created from the **+** menu of the explorer, with a trigger, what starts it (such as an HTTP request).

Each change is a **draft**: a change made in the editor and not committed yet. The console sends it to the API, which keeps it in PostgreSQL as a file (for example `orders.workflow.ts`). Nothing is written to the repository yet.

To show you the project, the API asks the execution server to read the files and to index them. The index lists the workflows, functions, events and tables found in the code, by the end of their file names. The editor also talks to a language server (the program that gives TypeScript its errors and completions) that the execution server runs. This is where "the repository is the truth" is visible: the flowchart you see is a view of a `.workflow.ts` file, the committed one or your draft of it.

### 3. Commit

You open **Changes**, tick the files, write a message and commit. The API asks the execution server to write the commit on the `dev` branch, signed with your account.

After the commit, the execution server runs checks in the background: types, lint (a check of the style and of common mistakes) and build. If you changed a table, it writes the database migration (the SQL that moves an existing database to the new shape). Then Dev is deployed again.

### 4. Test in Dev

The execution server builds the `dev` branch and starts each API of the project, with a PostgreSQL database (one per project) and a Valkey user of its own. You open the **test mode** in the editor, pick your workflow, fill in a request and send it.

Here the API reads Dev through its admin API, using a key it made for that environment, and the answer comes back to the console. Testing by an HTTP request leaves no run. A workflow started by an event does leave one, which you can follow step by step (chapter 6).

If a build fails, the previous code keeps running, and the console shows the error.

### 5. Go to Staging

When Dev looks right, you merge `dev` into `staging` from the branch menu of the editor. The API asks the execution server to perform the merge and, if a remote is linked, to push the result.

The tool deploys nothing here. You deploy the `staging` branch with the host of your choice (each API has a Dockerfile, chapter 5), give every API the same admin key (chapter 4), and then declare the environment in the tool, with the address of each application and that key. From then on the API reads Staging the way it reads Dev.

### 6. Go to Production

Production is the same step, one branch further: you merge `staging` into `main`, deploy it yourself, and declare the environment. Staging and Production are **protected** by default: their branch is read-only in the editor, and acting on them asks you to type the environment's name.

> **Note** Only Dev follows your commits by itself. For Staging and Production, the monitoring page tells you when the commit that runs is no longer the head of its branch, and leaves the deployment to you.

## Where the data lives

| Data                                     | Where                                               |
| ---------------------------------------- | --------------------------------------------------- |
| Projects, environments, drafts, accounts | PostgreSQL of the tool                              |
| Repositories                             | Disk of the execution server, and the remote if any |
| Runs, steps, events                      | PostgreSQL of each environment, in its `wf` schema  |
| Preferences, key of Local                | The browser                                         |

## In the code

- `README.md` and `docs/user/README.md`: the product and the guide for the people who use it.
- `docs/dev/architecture.md`: the short version of this chapter, kept beside the code.
- `apps/web`, `apps/api`, `apps/executor`: the three parts of the map; `apps/api/src/projects` holds the projects, their repositories, drafts and environments.
- `packages/generator`: the starter project that step 1 writes.
- ADR 0000 (`docs/decisions/0000-stack-decisions.md`): the stack. ADR 0020 (`docs/decisions/0020-environments-executor-and-conventions.md`): the environments and the execution server. ADR 0081 (`docs/decisions/0081-the-tool-is-neithly-studio.md`): the name of the tool and the names it kept.
