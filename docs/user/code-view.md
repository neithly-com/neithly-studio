# Code view

Write TypeScript directly, with the help of your project's own tools.

## Completion and errors

Completion, errors, **Go to the definition**, **Find the references**, **Rename the symbol** and **Format the file** work once the packages of the branch are installed, which the tool does by itself. The **Problems** panel gathers what is wrong.

The linter of the project (oxlint) marks its findings about a second after you stop typing. Hover one to read it and apply its fix.

## Editor settings

**Project settings** › **Editor** applies in this browser, to every project:

- **Format on save** (Ctrl S);
- **Show the linter's errors**;
- **Wrap long lines**;
- the **size** and **colours** of the code.

The same page says which view each kind of file opens in.

## Python files

Python files of a FastAPI application are coloured, and checked by Pyright, which the extension brings. It waits until the branch is installed, and reads other Python files as committed.

## Link to a line

Click a line number to select the line and copy its link; shift-click another number to take the lines between. **Copy the link to this line** is also in the right-click menu.

## Routes of a controller

A controller draws one route at a time. Pick it in the column on the left; above the chart come its method, path and the workflow it runs.

## Make a folder a module

In the menu of a folder, **Make it a module** writes its NestJS module and lists it in the module above. Its workflows, functions, events and controllers move to it. A route that uses more than the workflows stays where it is. The same goes when you move a file to a folder of another module: the module of its new folder lists it, and the module that listed it does not.
