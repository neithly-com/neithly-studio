# The editor

The editor works on a branch of the project. Your changes are drafts, saved on the server, until you [commit](commit.md).

## Find your way

The explorer shows the project by its **elements** or by its files. The end of a file name makes it an element:

| File           | Element                              | Views                              |
| -------------- | ------------------------------------ | ---------------------------------- |
| `.workflow.ts` | Workflow                             | Flowchart, Stack, Code             |
| `.function.ts` | Function shared by several workflows | Flowchart, Stack (read only), Code |
| `.event.ts`    | Event                                | Form, Code                         |
| `.table.ts`    | Table of the database                | Form, Code                         |

Right-click a folder or a file to create, rename, move or delete. A function's name becomes `like-this`. **Elements**, under the files, lists them with the drafts; a workflow with several versions is one row, the latest.

TypeScript needs the packages of the branch. The editor installs them by itself when you open a branch that has none: the status bar says "Installing the branch…", and TypeScript starts as soon as it is done. If the install fails, the bar offers **See the log** and **Try again**; it is not tried again by itself. Someone who can only read never starts an install. The packages of a branch nobody opened for two weeks are removed, and installed again when it is opened. Until the branch is installed, or while a file you have not committed adds a package, an import TypeScript cannot find is not counted as an error: the checks decide once the packages are there.

## Folders

Deleting a folder deletes its files (200 at most) in your changes: nothing leaves the branch before the commit. The window says what it takes out of other files, what still uses it, and which application goes with it. A folder that holds migrations cannot be deleted.

The tool knows an application by the `package.json` of its folder: delete that file, and the application is no longer built nor deployed from that branch.

Git keeps no empty folder: the tool adds an empty `.gitkeep` when a commit deletes the last file of a folder, and removes it when a file comes back.

## Several people on one file

The drafts of a branch are shared by everyone who edits the project.

- Your next save does not overwrite theirs: the tool merges both texts, as git does.
- Only the lines you both changed are conflicts, marked in the file. Settle them before the commit.
- If someone saves after your last save, the editor says who and when. **Merge both** puts the two texts together, and **Take their draft** shows theirs. **Keep my text…** first shows the lines that would disappear from theirs, then replaces it.

## Documentation

The documentation of your project is its `README.md` and the Markdown files of `docs/`.

**New page**, on the home of the editor, creates one in `docs/`. In the preview, a link to another page (`[Install](setup.md)`) opens it in the editor.

## Giving up a draft

**Discard the draft** (in the pane, or **Discard this change** in Changes) puts a file back as the branch has it.
For a file that only your drafts add, such as a workflow you just created, it also takes out of the
other files what creating it wrote there: its import, its route, its place in a module. What you
wrote in those files yourself stays.

## Commit

**Changes** lists your drafts with their differences. Tick what goes into the commit. The window
warns you about:

- a file that others need and that you did not tick;
- TypeScript errors in the open files;
- a [new version of a workflow](workflows.md#versions), and why it is needed;
- what the commit does to the data of Dev: the rows or the values it erases, rounds or cuts, and the
  changes of a table that its rows may refuse. Check the box to confirm what is lost.

If the branch changed under a draft, merge it in the editor first. After the commit, the checks run
in the background, and Dev is deployed again.
