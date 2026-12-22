# The editor

The editor works on a branch of the project. What you change is saved as drafts, on the server, and
goes into the repository when you commit.

A commit, and a merge of two branches, are signed with your account: the tool asks for no name and
no e-mail. When a change gives a workflow a new version, the commit window says so in a short sentence,
then lists what changed in plain words.

Wherever the console asks for a branch, a table, an event, a workflow or an application, the field is a
search bar: click it to see every choice, type to keep those that match. A branch is chosen from the
same list as in the editor's branch menu, with its folders, the environments that follow it and a
lock on the protected ones. A short fixed choice (a role, a unit) stays a plain list.

## Several people on one file

The drafts of a branch are shared by everyone who edits the project. When someone else saved the file
since you opened it, the editor says so before you type. Your next save does not overwrite theirs: the
tool merges the two texts as git does, and keeps the changes of both. A notice says so. Only the lines
that both of you changed are conflicts, marked in the file: settle them before the commit, as for a
merge with the branch. The file is not frozen while the other person saves: a save takes a moment, and
nothing is lost.

## Find your way

The explorer shows the project by its elements (workflows, functions, events, tables) or by its
files. Right-click a folder to create something in it or to delete it, a file to rename, move or
delete it. A window that creates a workflow, a function or an event says the folder it goes in: change it there. The name of a function is turned into lowercase words with hyphens as you type it. Under the files, **Elements** lists the workflows, functions, events and tables of the branch, drafts included: a click opens the file that declares one. Drag its lower edge to change its height. A folder that holds nothing but an empty `.gitkeep` loses it at the commit that adds a file to it (an empty `.gitkeep` left beside other files goes at the next commit, whatever it changes), and gets one back when the commit deletes its last file, so that git keeps the folder. **Collapse all**, at the head of the explorer, folds every folder, and the **+** next to it creates a workflow, a function, an event or a table. Search looks through the whole branch, and shows each line it finds in the colours of its file. The system files, the configuration of the tools
and the packages that run the engine, are greyed: the **Secondary files** setting hides them or shows them
as the others. The settings page also says the view each kind of file opens in (workflows, events,
tables, CSV and Markdown files), until you choose another one in the editor.

A folder is deleted with all its files, 200 at most, in your changes: nothing leaves the branch before
the commit. The window says what it takes out of other files, what still uses the folder, and which
application goes with it. A folder that holds migrations cannot be deleted.

The tool knows an application by the `package.json` of its folder. Delete that file, and the tool no
longer builds nor deploys the application from that branch; the rest of the folder stays.

What makes a file an element is the end of its name:

| File           | Element                              | Views                  |
| -------------- | ------------------------------------ | ---------------------- |
| `.workflow.ts` | Workflow                             | Flowchart, Stack, Code |
| `.function.ts` | Function shared by several workflows | Code                   |
| `.event.ts`    | Event                                | Form, Code             |
| `.table.ts`    | Table of the database                | Form, Code             |

## Visual views

A workflow opens in its flowchart, until you choose another view: the one you choose last is kept,
in this browser.

The flowchart and the stack are read from the code, and written back to it. The tool changes only
the lines concerned, and keeps your comments and your formatting.

A function and a controller have the same views, to read: each step of a function and each route
of a controller is drawn as a workflow is, one at a time, picked by its name above the chart. A
part opens its line in the Code view. They are not written from the chart yet: change them in
the code.

Some code has no visual form. It shows as a **Code** node, kept as it is, that you change in the
Code view. Nothing is lost by switching views.

The condition of an If has two sides, **As code** and **Form**: the form, shown first, lists comparisons joined by _and_ or _or_, as the filter of **Read a row** does. Each condition is laid out as a filter: its left side, the comparison, then its right side, each side a value given as a **Reference**, a **Fixed value** or an **Expression**. A comparison sets two sides against each other, or tests one name alone: _is true_ or _is false_ (`!paid`). A new If starts with no condition, which is always true. The form is offered whenever the condition is made of such comparisons; anything else (a call, a sum) stays **As code**. Each group has its own _and_/_or_ switch; **Add a group** nests one in another (three groups deep at most under the condition, each with a border of its own colour), and the grip beside a condition or a group drags it to another place, in its group or in another.

A value of a step is a **Reference** (a name the code has there), a **Fixed value** or an **Expression**. When the field or the column says the type of a fixed value (a text, a number), no type is asked: you type the value alone. **Add a value** (or **Add a field**) first opens the list of the fields or the columns to choose: a new one gets its row, where you give its value; one already there is changed where it is. Each value takes the whole width of its row, under its red trash can, which takes it off, or gives up a field still being added.

The drawer of a step that reads or writes the database starts with its **Table**, a list across the drawer: choose another table there. The columns a read keeps (**Fields kept**) are chips in a list with a search: take one off with its cross, add one by picking it in the list; the object it gives back is said again under it. Each condition of **Where** is a line: its column, as wide as the drawer allows, its comparison, then a red trash that takes it off; a condition being added has the same line, its trash giving it up, and is written as soon as it is whole (a comparison such as _is empty_ at once, any other once its value is given). The conditions of a level are all joined by _and_ or all by _or_, chosen once in **Joined by**, at the top of the level: the **Where** itself, and each group, which has no name. **Add a group** puts a group at the end of a level and a group goes in a group, three levels deep at most, each with a border of its own colour. The grip at the left of a condition or a group drags it, after a short press, to another place, in its group, out of it or into another; a line shows where it will land, and a group left with nothing goes.

A step that runs a node of an extension has the name and the icon of that node. Its drawer is a **Form** of what the node asks: a value per field, with its type and its limits, and the word **Required** beside the name of a field you must give. A field has the name its extension gives it, in your language, with its name in the code at the right; without one, it shows its name in the code. **Code** shows the call instead. A field that is not required is taken off with its red trash can.

A step that reads rows can compute a column: under the columns it keeps, **Add a computed column** takes a name and a kind: **Join text** (columns and texts, one after the other) **Calculate** (columns and numbers, with `+ - * / %` between them) or **Date** (the year, month or day of a date, the days between two dates, a date some days later), built from lists with no code to type. **Advanced** takes an expression over the columns of the table (`first_name || ' ' || last_name`, `total_cents * 2`), with text, numbers, `+ - * / %`, `||` and the functions `lower`, `upper`, `concat`, `coalesce`, `length`, `abs` and `round`, and `year`, `month`, `day`, `days_between` and `add_days` for dates. It is written in the `select` of the step, and its trash can takes it off.

A node whose code has a problem carries a small mark, red for an error and amber for a warning; hover it to read the problem. Click a node to open its drawer, where you change its settings. A block of code, and a step written as code, show their code in colour there, with an **Open in the editor** button that goes to it in the Code view. A step has a **Documentation** field there: it is kept as `//` comment lines above the step in the code, and read from them. Right-click a node, or press the
A node whose code has a problem carries a small mark, red for an error and amber for a warning; hover it to read the problem. Click a node to open its drawer, where you change its settings. A block of code, and a step written as code, show their code in colour there, with an **Open in the editor** button that goes to it in the Code view. The groups of parameters there (the inputs, the filter, what happens when no row is found, the fields kept, the failures and retries, the name and documentation), each under a line, fold when you click their title, and stay folded for the next node, in this browser. A step has a **Documentation** field there: it is kept as `//` comment lines above the step in the code, and read from them. Right-click a node, or press the
menu key on it, to **Open** it, **Rename** it, **See in the code** where it is written, or
**Delete** it. Renaming and deleting open its drawer on its name or on the question that asks you to
confirm the deletion.

The same menu moves nodes that exist. **Put in a block** surrounds the node with a new Transaction,
Try or Group; to put several in one block, click the first, hold Shift and click the last, then
right-click one of them: they follow each other in the same list. **Take out of save** puts a node
just after the block it is in, and **Take the block off, keep the nodes** removes a Transaction, a
Try or a Group without what it holds. You can also press a node for a moment and drag it, in the
flowchart as in the stack: a line shows where it goes, in a block, out of it or higher up. Where the
line is red, the node cannot go there, and the reason is written next to it: most often, another
node uses its result, and the two move together. Press Escape to give up a drag. **Ctrl Z** takes
back the last change, and **Ctrl Shift Z** makes it again.

When an edit is refused, the tool says why. The most common reasons are a name already taken, a
value used further down, and code that only exists in the Code view.

The step **Aggregate a column** gives the **Sum**, the **Average**, the **Minimum** or the **Maximum** of a column of numbers: pick the **Calculation** in its drawer, then the column **Over the column**.

The **Settings** tab of a workflow shows what starts it. A start by an event is changed by choosing another event; any other kind of start written as `trigger: { type: "…" }` (http, cron, table, discord) is changed in its **Kind of start** list, which rewrites that `type` and nothing else.

## Code view

The Code view has completion, errors, **Go to the definition**, **Find the references**, **Rename
the symbol** and **Format the file**. They need the packages of the branch to be installed, which the
tool does by itself. The Problems panel gathers what is wrong in the project.

The project's own linter (oxlint) marks its findings in the code beside the type errors, about a
second after you stop typing. Hover a mark to read it; when the linter has a fix, it is offered under
the message.

The **Editor** tab of the project settings sets the code editor, in this browser and for every
project: **Format on save** (Ctrl S formats a TypeScript file with the project's formatter, then
saves it), **Show the linter's errors** (off, only the type errors are drawn), **Wrap long lines**,
the **size** of the code, and its **colours**: as the console's theme, or always dark.

Python files of a FastAPI application are coloured too, and their errors come from Pyright, which the
FastAPI extension brings. Pyright reads the libraries the application installed, so it waits until
the branch is installed, as the status bar says. It reads the other Python files as committed.

**Link to a line.** A click on a line number selects the line and copies the link to it; shift and a
click on another number takes every line between. **Copy the link to this line** in the menu of a
right click does the same from the caret or the selection. The link opens the editor on that branch
and file with those lines selected.

**Routes of a controller.** A controller file draws one route at a time. The routes are listed in a
column on the left (each with its method in colour; drag its border to size it), and over the chart
come the method and path of the route shown, with the name and the documentation of the workflow it
runs.

**Make a folder a module.** In the menu of a folder of an application, **Make it a module** writes its
NestJS module and lists it in the module above. What that module lists of the files of the folder (its
workflows, functions, events, controllers) moves to the new one, and so do the routes its controllers
serve for those workflows, in a controller of the folder that is made when it has none. A route that
uses more than the workflows stays where it is. The same goes when you move a file to a folder of
another module: the module of its new folder lists it, and the module that listed it does not.

## Documentation

The documentation of the project is its `README.md` and the Markdown files of `docs/`, as GitHub
shows them. The home of the editor lists its pages; **New page** makes one in `docs/` from its title.
A Markdown file opens with its source and its preview side by side. In the preview, a link to another
page (`[Install](setup.md)`, from the folder of the page) opens it in the editor. Drag the bar between
the source and the preview to the left or the right (or move it with the arrow keys; a double click
shares the width again): the editor keeps the width you chose, for the documentation of a workflow as
well.

In the list of names a value can refer to, those of another type than the field expects (a number for a text, say) come last and are greyed; you can still pick them.

## Tables

Add a column, choose its type, its default and its constraints. You never write the migration:
after the commit, the tool generates it with drizzle-kit and commits it in turn. If a column may
have been renamed rather than deleted and created, it asks you. It does not ask about a column you
renamed with the tool, in its form or in the Code view: the tool keeps its values. When TypeScript
does not answer (the branch is not installed yet, or it is not responding), a column renamed in the form
is renamed in its file only, and the form says so: the code that reads it is not followed.

**Uniqueness and indexes** lists what covers several columns: _Unique over nom, ville_ forbids two rows with the same pair, an index makes searches on its columns faster. Add one with its button: the block shows its kind and a list of the columns with a search, whose picks become chips; their order is the order of the index (drag a chip, or move it with Alt and the arrows). Remove one with its trash can. They are written as the third argument of the table in the code.

**A constraint over the row** compares columns of the same row, like a maximum that must stay above a minimum. Its button opens the block with its name and its expression, a code block over `value` (`value.maximum >= value.minimum * 2`) that proposes `value`, then the columns after `value.`; it takes numbers, text, `+ - * / %`, comparisons, `&&`, `||` and `!`. It is written as a named `check` of the table, and listed under _Rules written in the code_, where its trash can takes it off.

In the constraints of a text field, **Format** offers the usual formats (email, URL, UUID, date, IP…) and **Custom**: only Custom shows the **Pattern** field, a regular expression. A format and a pattern do not go together, so picking one removes the other.
A table, and each column (with its book button), has a display name and documentation. They are kept in the code as comment lines above it (`// @name Invoices` for the name), so the Code view and the form agree.

A new column can be a list of values of its type: tick **A list of values**. A list has no default value, and a relation cannot be a list.

**Add a column** writes one at once: an optional text named `column_1` (then `column_2`…), which you rename, retype and constrain in its row. The pencil beside a default turns its text into a field in the cell: type or pick the value, press Enter, and the cell says it again.

Renaming a column, or a field of an event, also renames it in the code that reads it, in every
application: each file changed becomes a draft. When something has to be written by hand, the tool
gives the file and the line. TypeScript must be ready, as the status bar says.

TypeScript needs the packages of the branch. When you open a branch that has none yet, the editor
installs them by itself: the status bar says "Installing the branch…", and TypeScript starts as soon
as it is done, without pressing anything. If the install fails, the bar says so, with **See the log**
and **Try again**; it is not tried again by itself. Someone who can only read never starts an install.
The packages of a branch nobody opened for two weeks are removed, and installed again when it is opened.

The pencil beside the type of a column changes it: pick the new type, with the values of a list or
the table a relation points at. The rest of the column stays as it is; its default stays when the
new type means the same by it (a number, the time of writing), and goes otherwise. On a list of
choices it also edits the values and keeps the type: dropping a value that a row holds makes the
migration fail, which the window of the commit says. The key of a table is changed in the Code view.

Deleting a table or a column deletes its data as soon as the migration is applied. Changing the type
of a column may change its values for good: a decimal made an integer is rounded, and a text longer
than the new length is cut. The commit window says so before you commit.

## Commit

**Changes** lists your drafts with their differences. Tick what goes into the commit. Arrows move from one change to the
next, an icon opens the file in the editor, and the window closes by itself when you discard the last
change. The window warns you about:

- a file that others need and that you did not tick;
- TypeScript errors in the open files;
- a [new version of a workflow](workflows.md#versions), and why it is needed;
- what the commit does to the data of Dev: the rows or the values it erases, rounds or cuts, and the
  changes of a table that its rows may refuse. Check the box to confirm what is lost.

If the branch changed under a draft, merge it in the editor first. After the commit, the checks run
in the background, and Dev is deployed again.

The tests run when you ask: the badge of the tests, next to that of the checks, runs those of the
branch (the ones the generator wrote and yours) and shows how they ended, with their output under
"See the details". They run on what is committed, not on the drafts.

## Merge branches

The branches are managed here only, in the branch menu above the files: **Create a branch from…**
makes one, and for the branch you work on, **Download the code of…** gives it as a zip while the
project has no remote, and **Delete the branch…** removes it, unless it is the default branch or the
branch of an environment. The deletion says first what goes with it: nothing when another branch has
all its commits, else the commits lost and the drafts kept, and then asks for its name. Once it is
deleted, the editor opens the default branch.

The branch menu also has **Merge into another branch…**. Choose the branch to merge into: the dialog says
what the merge does (a fast-forward, a merge commit, nothing to merge), how many commits it brings,
and lists the files that both branches changed, which it does not merge: **Settle the conflicts** keeps one side of each or lets you write the text, and saves it as one commit on the branch you merge. The merge is made with git, on
the commits the dialog showed: if either branch moved meanwhile, it is refused and you check again.
With a remote repository, the tool fetches the branches first and pushes the merged one. When the
branch is an environment's protected branch, type the name of the environment to confirm.
