# Overview

_In short: Neithly Studio is a self-hosted tool to build applications of any kind. You describe tables, routes and workflows in a web console, and the tool writes them as ordinary TypeScript code in a git repository, next to the websites and other applications of the same project. A few parts share the work: the console in the browser, an API, an execution server that runs your code, and the environments where your applications run. This chapter names them, gives four ideas that explain most design choices, and follows one project from nothing to production. Words in bold are defined where they first appear and are collected in the glossary at the end ([Glossary](10-glossary.md))._

## What the tool is

Neithly Studio is a self-hosted tool: you run it on your own server, and your data stays there. It lets you build applications without starting from a blank file: their data, their routes, the workflows that do the work, and the websites in front of them.

You work in a **console**, a web application that opens in your browser. It is visual editing on top of real code: you click and draw, and what the tool saves is the same code a developer would have typed. A project is a set of **applications**. Two families exist today: an **API** is an application that answers requests (such as `POST /orders`), and a **website** is an application that serves pages. In the console you add tables and routes to an API and draw its workflows. A **workflow** is a sequence of steps, such as "send an invoice, wait for the payment, send a receipt". It survives a crash or a restart, because each finished step is recorded and never runs again.

The console creates APIs, in TypeScript (NestJS, a Node.js framework for servers) or, with an extension, in Python (FastAPI). A website built with Vite (a build tool for web front ends) is recognised as soon as its folder is committed in the project; it shares the same commits, branches and environments, and the tool checks that its page answers. [Projects, applications and environments](04-projects-applications-environments.md) gives the full table of what the tool does with each kind.

Nothing you draw is hidden in a database of the tool, except your unsaved edits (step 2 below). Each project is an ordinary **git repository** (a folder with its history, as developers use to keep code), and a **monorepo**: one repository holding several applications. The tool's own source is a monorepo too. You can open a project in your own editor, change it, and host it where you like: the tool is a way to see and edit that code, not a place that locks it in.

![The projects page of the console, redrawn and simplified: one project with an API and a website, one row per application, one column per environment.](figures/01-projects-grid.svg)

Take an online shop as the running example: an API that takes the orders and a website that shows them. Both live in one project, and the console shows them in one grid. The grid has one row per application, one column per environment, and for each cell what answers there. The rest of this manual explains what stands behind that grid.

## Where to start

The chapters can be read in order, or by what you came for.

- **Run the tool** (install, secure, back up, update): chapters 2, 8 and 9.
- **Build projects** (understand what the console writes and how it runs): chapters 1, 4, 5 and 6.
- **Write an extension**: chapter 7.
- **Review the security**: chapter 8, with chapters 2 and 3 for the parts it mentions.

The user guide, in `docs/user`, covers the screens; this manual explains how the parts fit together.

## Four ideas to keep in mind

Most of the choices in this manual follow from four ideas.

- **The repository is the truth.** The tool keeps no second description of a project. What it shows is read from the code, at a given commit (a saved state of the repository), with your unsaved changes on top.
- **An unknown form stays code.** The tool recognises a workflow, a table or an event by the end of a file name and by its shape. When it does not recognise something, it shows it as code and keeps it as it is. It never rewrites or guesses it.
- **PostgreSQL is the truth of the runs.** A **run** is one execution of a workflow. Its state lives in the database of the environment it runs in, so a crash or a lost queue never loses it (chapter 6).
- **Your code never runs in the API.** It runs in a separate part, the execution server, which has a system user for each project (chapter 3).

## The map of the parts

![The parts of the tool, the credential on each call, and where a website fits.](figures/01-map-of-the-parts.svg)

| Part                               | What it does                                                                                                                                      |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Console (`apps/web`)               | What you see in the browser: the editor, the runs, the settings. A React application.                                                             |
| API (`apps/api`)                   | The single door of the console. It knows accounts, projects and environments, and is the only part that writes to the tool's own database.        |
| Execution server (`apps/executor`) | Everything that touches code: git, installing packages, checks, Dev, and the editor's language servers. Only the API may call it.                 |
| Repositories                       | One git repository per project, on the disk of the execution server. A remote at GitHub or another host is optional.                              |
| Dev                                | The project's APIs, run by the execution server and redeployed at each commit, each project with a database of its own. It does not run websites. |
| Staging and Production             | The same applications, hosted by you. The tool does not deploy them: it reads them.                                                               |
| Local                              | The project on your own machine, read by the desktop application with its own key. A plain browser cannot read it.                                |

An **environment** is a place where a project runs: Local, Dev, Staging or Production. [Chapter 4](04-projects-applications-environments.md) describes them. [Chapter 2](02-the-single-image.md) describes how the tool is packaged, and [chapter 3](03-console-api-and-execution-server.md) how its parts talk.

## From nothing to a running application

The story follows one project from an empty page to production. Each step says what you do and which part acts, and the figure shows which steps are the tool's and which are yours.

![The path of a change, step by step: what you do, which parts act, and which steps are yours.](figures/01-story-timeline.svg)

### 1. Create the project

You open the console, choose **New project**, give it a name and keep **Start from scratch**. Only an administrator may do this; the first account made on a new tool is the administrator (chapter 2).

The tool records the project and its four environments, then makes a repository on its server with a starter commit and three branches. You work on `dev`. The project starts empty; the steps of creation are in chapter 4.

### 2. Build as drafts

You add an application, then a table, a route and a workflow. A **table** is a table of the database, described in the console. A workflow starts from a trigger, such as an HTTP request.

Each change is a **draft**: a change made in the editor and not committed yet. The API keeps it in its database as a file (for example `orders.workflow.ts`); nothing is written to the repository yet. To show you the project, the API asks the execution server to read the files and index them: the index lists the workflows, functions, events and tables found in the code, by the end of their file names. The flowchart you see is a view of a `.workflow.ts` file, the committed one or your draft of it. The editor's errors and completions come from a **language server** (a program that reads the project and answers an editor's questions) that the execution server runs.

### 3. Commit

You open **Changes**, tick the files, write a message and commit. The execution server writes the commit on `dev`, signed with your account. It then runs checks in the background: types, lint (a check of style and common mistakes) and build. If you changed a table, it writes the **migration**, the SQL that moves an existing database to the new shape. Then Dev is deployed again.

### 4. Test in Dev

The execution server builds `dev` and starts each API of the project, with a database of its own. You open the **test mode** in the editor, pick a workflow, fill in a request and send it. The API reads Dev through its admin API (the set of routes each API offers the tool, [chapter 4](04-projects-applications-environments.md)), with a key it made for that environment, and the answer comes back to the console. A request sent this way leaves no run; a workflow started by an event does, and you can follow it step by step (chapter 6). If a build fails, the previous code keeps running and the console shows the error.

### 5. Go to Staging, then Production

When Dev looks right, you merge `dev` into `staging` from the branch menu of the editor, and later `staging` into `main` (chapter 4 says what a merge checks and which branches are protected). A website goes through the same steps: its folder is committed and merged like the rest.

The tool deploys nothing here. You deploy the branch with the host of your choice (each API has a Dockerfile, chapter 5), then declare the environment in the tool, with the address of each application and, for an API, its admin key. A website has an address only. From then on the tool reads that environment as it reads Dev, and its monitoring page tells you when the commit that runs is no longer the head of its branch.

## Where the data lives

| Data                                     | Where                                               |
| ---------------------------------------- | --------------------------------------------------- |
| Projects, environments, drafts, accounts | PostgreSQL of the tool                              |
| Repositories                             | Disk of the execution server, and the remote if any |
| Runs, steps, events                      | PostgreSQL of each environment, in its `wf` schema  |
| Preferences                              | The browser                                         |
| Key of Local                             | The desktop application                             |

## In the code

- `README.md` and `docs/dev/architecture.md`: the product, and the short version of this chapter kept beside the code.
- `apps/web`, `apps/api`, `apps/executor`: the three apps of the tool; `packages/generator` writes the starter project of step 1.
