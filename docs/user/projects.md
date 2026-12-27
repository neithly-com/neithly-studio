# Projects

A project is one git repository. The tool keeps its own copy of it, with or without a remote.

## Applications

Each folder of `apps/` is an application.

| Kind        | What it runs                                |
| ----------- | ------------------------------------------- |
| **API**     | NestJS with the workflow engine, or FastAPI |
| **Website** | A site built with Vite                      |

### Add an application

1. On the project page, add an API, or choose **New application** under the applications in the sidebar.
2. Choose its model: **NestJS** (workflows, events and tables), or one an [extension](extensions.md) brings, such as **FastAPI** in Python.
3. Commit it in the editor: it goes into your changes first, and exists once committed.

> A FastAPI application has its health, its admin API and its logs, and reads the tables of the project through SQLAlchemy. Workflows and events stay in the NestJS APIs.

An API committed on the branch of Dev runs there at once, before any merge. Deleted on that branch, it stops there, and stays in the project as long as the default branch has it. Dev does not run a website yet: the tool lists it on the project page, and in Staging and Production it checks the address you give.

The tool also finds the applications you add to the repository yourself, on the default branch and on the branch of Dev. When it does not recognise a folder, the project settings say why.

### Read the project page

The project page shows each application in each environment.

![The project page: each application in each environment](images/en/projects-overview.webp)

| Part                     | What it shows                                                                               |
| ------------------------ | ------------------------------------------------------------------------------------------- |
| Head of an environment   | Its name (a link to its dashboard), its state, the branch it follows, a lock when protected |
| An API in an environment | The commit it runs, linked to the host of the remote, and when that commit was made         |

### Change an application

The gear of the application on the project page opens its **Settings** tab, where you change its name and its group. Its folder and its type are read from the code.

### Remove an application

1. In its **Settings** tab, under **Danger zone**, choose **Remove…**. The deletion of its folder goes into the changes of the branch of Dev.
2. Commit it in the editor, then merge it into the default branch.
3. Back in the same place, choose **Delete…**: the tool forgets its addresses and its keys.

## The projects page

The home page lists the projects as **Cards** or as a **List**; the choice is kept in this browser. The cards show three environments at most (Local left out, then **+N**).

![The list of projects](images/en/projects-list.webp)

The **project menu** of the sidebar lists the five projects opened last, and opens each on the environment you last used. When a project has more applications than the sidebar can show, a count appears beside **Applications** and the list fades at its bottom edge until you reach its end.

## Tags and groups

In the settings of a project, **General** holds what its card shows: a description, tags and a group.

Add a tag with Enter or a comma, remove one with Backspace in the empty field; tags that other projects use are proposed as you type.

## The settings

Anything that deletes or discards asks first, and says what is lost and what stays, in short lines or in groups you open when there is a lot to read.

Two projects never take one name, whatever its case: the field says so, and nothing is saved until
another is typed.

## Banner and icon

A project page can carry a banner: a band at the top, which is an image or a colour of the palette.
Set it in **Project settings**, in the **Appearance** card: **Choose an image** (PNG, JPEG, WebP or
GIF; one over 2 MB is reduced, except an animated one), or pick a colour below it; **Remove the image** takes it away. The icon of a
project can be an image too (square; one over 256 KB is reduced, except an animated one): it takes the place of the icon of the set on
the card, the page and the sidebar. SVG files are not taken.
