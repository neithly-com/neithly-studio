# Visual editor

Draw a workflow as a flowchart or a stack. Both are read from the code and written back to it: the tool changes only the lines concerned, and keeps your comments and formatting.

## Views

A workflow opens in its flowchart, until you choose another view. Your choice is kept in this browser. Code with no visual form shows as a **Code** node, kept as it is. Its drawer has the code in colour: TypeScript proposes the variables, properties and functions as you type, and an error (a missing parenthesis, a text that is multiplied) is said under the field before anything is written. A calculation is written there, in TypeScript.

Functions and controllers have the same views, to read only: pick a step or a route by its name above the chart. A part opens its line in the [Code view](code-view.md).

## Edit a node

- **Click** a node to open its drawer. Groups of settings fold when you click their title.
- **Right-click** it (or press the menu key) to **Open**, **Rename**, **See in the code** or **Delete**.
- A small mark flags a problem: red for an error, amber for a warning. Hover to read it.
- The top bar counts the errors and warnings of the whole branch. Click the count to list them by file, the open one first: click a line to go to the place, click a file name to fold or unfold its list. Some have a button that mends them.
- A step has a **Documentation** field, kept as `//` comments above it in the code.
- Blocks of code show their code, with **Open in the editor**.

When an edit is refused, the tool says why: usually a name already taken, a value used further down, or code that exists only in the Code view.

## Move nodes

- **Right-click** a node, then **Put in a block**, to surround it with a new Transaction, Try or Group.
- For several nodes: click the first, hold Shift and click the last, then right-click one of them. They must follow each other.
- **Take out of save** puts a node just after its block. **Take the block off, keep the nodes** removes a Transaction, a Try or a Group without what it holds.
- **Drag** a node after a short press, in the flowchart or the stack: a line shows where it goes. A red line means it cannot go there, with the reason beside it: often, another node uses its result, and the two move together. Escape gives up.
- **Ctrl Z** takes back the last change, **Ctrl Shift Z** makes it again.

## Values

A value of a step is one of three:

| Kind            | What you give                |
| --------------- | ---------------------------- |
| **Reference**   | A name the code has there    |
| **Fixed value** | A text, a number…            |
| **Expression**  | Code that computes the value |

**Add a value** (or **Add a field**) lists the fields to choose. In the list of references, names of another type than expected come last, greyed. A field of the input that cannot go to the field asked (a plain text for a date column, the whole input for a text) is refused with a sentence, picked or typed; a day or a date and time goes to a date column as it is.

## Conditions

The condition of an **If** has two sides, **Form** and **As code**.

- The form lists comparisons joined by _and_ or _or_. A side is compared to another, or a name is tested alone (_is true_, _is false_).
- _Is equal to_ with **Nothing (null)** on the right reads as _is empty_ in the title of the node, and a line under the comparison says so until the right side is given.
- A new If has no condition: it is always true.
- **Add a group** nests conditions, three deep at most. Drag the grip of a condition or a group to move it.
- Anything else (a call, a sum) stays **As code**.

## Database steps

The drawer starts with the **Table**.

- **Fields kept**: chips in a list with a search. Take one off with its cross, add one by picking it; the object the read gives back is said under it.
- **Where**: one line per condition. Choose _and_ or _or_ once per level in **Joined by**. Groups nest three deep.
- **Add a computed column**: **Join text**, **Calculate** or **Date**, built from lists. **Advanced** takes an expression (`first_name || ' ' || last_name`, `total_cents * 2`) with `+ - * / %`, `||`, `lower`, `upper`, `concat`, `coalesce`, `length`, `abs`, `round`, `year`, `month`, `day`, `days_between` and `add_days`.
- **Aggregate a column** gives the **Sum**, **Average**, **Minimum** or **Maximum** of a column of numbers.

## Extension steps

A step that runs a node of an extension has the name and the icon of that node. Its drawer is a **Form** of what the node asks: a value per field, with its type and its limits, and the word **Required** beside the name of a field you must give. A field has the name its extension gives it, in your language, with its name in the code at the right; without one, it shows its name in the code. **Code** shows the call instead. A field that is not required is taken off with its red trash can.

## What starts a workflow

The **Settings** tab shows it, under **Started by**: **HTTP request**, **Event** or **Schedule**.
Change an event by choosing another one, and a schedule with its fields. Changing the kind of start
rewrites the input of the workflow and adds its route (`POST /<name>`) or removes it: you are asked
first when a route or an input is lost. A start written otherwise is changed in the **Code** view.
