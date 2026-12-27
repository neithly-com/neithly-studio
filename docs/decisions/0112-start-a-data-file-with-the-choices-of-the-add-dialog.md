# 0112. A data file starts with the choices made when adding an extension

Date: 27 December 2026. Status: accepted in principle by the owner on 27 December 2026 (the
smallest addition, applied at install and shown in the preview); the diagram below has not been shown
to them yet. Completes 0051 (the plan) and 0090 (the data of an extension, kept by
its screens). Task #2369.

## Context

An extension keeps its settings in a file of its `data/` folder, which its screens read and write
(Scope: `data/scope.json`). The add dialog asks the choices of the extension, but a choice only picks
one plan among at most 32, and every plan copies the files of the package as they are. A choice could
not reach the data file, so the person had to make it a second time, on a screen of the extension.

## Decision

- **A `set` operation in the plan.** It names a JSON file the plan copies and gives `values` by their
  path in the file (`"groups.source": "table"`). A path that does not exist is made; one that crosses
  something other than an object is refused, with a message the console says in its language.
- **Written once, when the extension is added.** An update never writes them again: the file is the
  person's after that, and the three-way merge keeps what they changed. Removing and adding again
  starts over, as it does for every file.
- **`initial` in `defineExtension`**: for a file of the package, a function of the settings that gives
  its starting values. `build` turns it into one `set` operation in the plan of each combination,
  and none where it gives nothing. The plan stays plain data: the tool never runs the code of an
  extension to add it (0051).
- **Nothing new in the dialog.** The settings are the ordinary ones; the preview already lists the
  files that change, and shows this one with its values.

```mermaid
flowchart TB
  subgraph before["Before"]
    B1["Add dialog:<br/>choice of the extension"] --> B2["One plan among 32<br/>copies data/scope.json as it is"]
    B2 --> B3["The person makes the same choice again<br/>on the Scope screen"]
  end
  subgraph after["After"]
    A1["Add dialog:<br/>choice of the extension"] --> A2["The plan of that choice<br/>copies data/scope.json<br/>and sets groups.source"]
    A2 --> A3["The preview shows the file<br/>with its values"]
    A3 --> A4["The Scope screen opens<br/>on the choice already made"]
  end
```

## Rejected

- Writing the choice in the lock, or in a table: the rules of an extension are files of the project,
  read and versioned with it (0090).
- A script the extension runs to add itself: the tool does not run the code of an extension for it
  (0051), and a preview could not show what it does.
- A `set` that also runs at an update: it would overwrite what the person changed on the screen, or
  conflict with it at every update.
- One data file per choice, renamed at the copy: a plan copies the files as they are, and the screens
  would have to know every name.

## Consequences

- The plan format has one more operation; an older tool refuses a plan with it, which is the rule of
  0051 for an unknown operation.
- An extension whose data file is not a JSON object cannot use it: the message says so when it is
  added.
