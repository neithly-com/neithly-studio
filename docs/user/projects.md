# Projects

A project is one git repository. The tool keeps its own copy of it, with or without a remote.

## Applications

Each folder of `apps/` is an application. A project holds 12 at most.

| Kind        | What it runs                                |
| ----------- | ------------------------------------------- |
| **API**     | NestJS with the workflow engine, or FastAPI |
| **Website** | A site built with Vite                      |

### Add an application

1. On the project page, add an API, or choose **New application** under the applications in the sidebar.
2. Choose its model: **NestJS** (workflows, events and tables), or one an [extension](extensions.md) brings, such as **FastAPI** in Python.
3. Commit it in the editor: it goes into your changes first, and exists once committed.

> A FastAPI application has its health, its admin API and its logs, and reads the tables of the project through SQLAlchemy. Workflows and events stay in the NestJS APIs.

Committed on the branch of Dev, it runs there at once, before any merge. Deleted on that branch, it stops there, and stays in the project as long as the default branch has it.

The tool also finds the applications you add to the repository yourself, on the default branch and on the branch of Dev. When it does not recognise a folder, the project settings say why.

### Read the project page

The project page shows each application in each environment.

| Part                     | What it shows                                                                               |
| ------------------------ | ------------------------------------------------------------------------------------------- |
| Head of an environment   | Its name (a link to its dashboard), its state, the branch it follows, a lock when protected |
| An API in an environment | The commit it runs, linked to the host of the remote, and when that commit was made         |

Each environment starts with its own colour and icon: Local green with a laptop, Dev blue with code, Staging amber with a flask, Production pink with a rocket. Change them in its settings.

### Change an application

The gear of the application on the project page opens its **Settings** tab. There you change its name and its group (pick one, or **New group…**). Its folder and its type are read from the code. A website, or an application that is not running, has no tabs: its settings are at the foot of its page.

### Remove an application

1. In its **Settings** tab, under **Danger zone**, choose **Remove…**. The deletion of its folder goes into the changes of the branch of Dev.
2. Commit it in the editor, then merge it into the default branch.
3. Back in the same place, choose **Delete…**: the tool forgets its addresses and its keys.

## The projects page

The home page lists the projects as **Cards** or as a **List**. The choice is kept in this browser. Search, tags and group narrow both views.

| View      | What it shows                                                                                                                                |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| **Cards** | The environments the project deploys (three at most, Local left out, then **+N**), when it was last opened and by whom                       |
| **List**  | A project per row, a column per environment (a word and an icon, a dash when nothing is deployed), and the ways to editor, runs and settings |

The **project menu** of the sidebar lists the five projects opened last and opens each on the environment you last used. **All projects** leads to the others.

## Tags and groups

In the settings of a project, **General** holds what its card shows: a description, tags and a group.

- **Add a tag**: type it, then press Enter or a comma. Tags that other projects use are proposed as you type.
- **Remove a tag**: its red trash button, or Backspace in the empty field.
- **Group**: choose an existing one, or **New group…**.

## The settings

The settings of a project, an environment or an application are cards, one per subject. Anything that deletes or discards asks first, and says what is lost (red), what to check (amber) and what stays (green).

Two projects never take one name, whatever its case: the field says so, and nothing is saved until
another is typed.

## Banner and icon

A project page can carry a banner: a band at the top, which is an image or a colour of the palette.
Set it in **Project settings**, in the **Appearance** card: **Choose an image** (PNG, JPEG, WebP or
GIF; one over 2 MB is reduced, except an animated one), or pick a colour below it; **Remove the image** takes it away. The icon of a
project can be an image too (square; one over 256 KB is reduced, except an animated one): it takes the place of the icon of the set on
the card, the page and the sidebar. SVG files are not taken.
