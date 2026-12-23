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

| You want to…                 | Do this                                                                                                                |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Create, rename, move, delete | Right-click a folder or a file                                                                                         |
| Create an element            | **+**, or right-click a folder. The window says the folder it goes in; a function's name becomes `like-this`           |
| See the elements             | **Elements**, under the files, drafts included. A workflow with several versions is one row, the latest `v3 · current` |
| Search                       | **Search** looks through the whole branch                                                                              |
| Hide system files            | The **Secondary files** setting                                                                                        |

Wherever the console asks for a branch, a table, an event, a workflow or an application, the field is a search bar.

TypeScript needs the packages of the branch. The editor installs them by itself when you open a branch that has none: the status bar says "Installing the branch…", and TypeScript starts as soon as it is done. If the install fails, the bar offers **See the log** and **Try again**; it is not tried again by itself. Someone who can only read never starts an install. The packages of a branch nobody opened for two weeks are removed, and installed again when it is opened. Until the branch is installed, or while a file you have not committed adds a package, an import TypeScript cannot find is not counted as an error: the checks decide once the packages are there.

## Folders

Deleting a folder deletes its files (200 at most) in your changes: nothing leaves the branch before the commit. The window says what it takes out of other files, what still uses it, and which application goes with it. A folder that holds migrations cannot be deleted.

The tool knows an application by the `package.json` of its folder: delete that file, and the application is no longer built nor deployed from that branch.

Git keeps no empty folder: the tool adds an empty `.gitkeep` when a commit deletes the last file of a folder, and removes it when a file comes back.

## Several people on one file

The drafts of a branch are shared by everyone who edits the project.

- If someone saved a file since you opened it, the editor says so before you type.
- Your next save does not overwrite theirs: the tool merges both texts, as git does.
- Only the lines you both changed are conflicts, marked in the file. Settle them before the commit.
- If someone saves after your last save, the editor says who and when. **Merge both** puts the two texts together, and **Take their draft** shows theirs. **Keep my text…** first shows the lines that would disappear from theirs, then replaces it.

## Documentation

The documentation of your project is its `README.md` and the Markdown files of `docs/`.

1. The home of the editor lists its pages. **New page** creates one in `docs/` from its title.
2. A Markdown file opens with its source and preview side by side. Drag the bar between them to resize.
3. In the preview, a link to another page (`[Install](setup.md)`) opens it in the editor.
