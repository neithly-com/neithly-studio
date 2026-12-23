# Tables

Describe your data in a form. You never write a migration: after the commit, the tool generates it and commits it too.

A table can be made before any API; the window then says that nothing reads it yet.

## Columns

| You want to…                 | Do this                                                                              |
| ---------------------------- | ------------------------------------------------------------------------------------ |
| Add a column quickly         | **Add a column**: an optional text named `column_1`, to rename and retype in its row |
| Choose everything first      | **Describe a new column**                                                            |
| Limit to a list of values    | Tick **A list of values** (no default value, not for a relation)                     |
| Change a default             | The pencil beside it, then Enter                                                     |
| Check a text                 | A **Format** (email, URL, UUID, date, IP…) or a **Custom** pattern, not both         |
| Document a table or a column | The book button: a display name and documentation, kept as comments in the code      |

## Rename or change a column

Renaming a column (or a field of an event) renames it in the code that reads it. Each file changed becomes a draft; what must be done by hand is listed with file and line. TypeScript must be ready.

The pencil beside the type changes it. The default stays when it still means the same. On a list of choices, it also edits the values: removing a value that a row holds makes the migration fail, and the commit window says so.

The key of a table is changed in the Code view.

> If a column may have been renamed rather than deleted and created, the tool asks you. It does not ask about a column you renamed with the tool: its values are kept. When TypeScript does not answer (the branch is not installed yet, or it is not responding), a column renamed in the form is renamed in its file only, and the form says so: the code that reads it is not followed.

## Options of a column

The options of a column are tags: **Optional**, **Unique**, **Private**, **List of values**, **Primary key**. In **New table**, they sit in one field of the column; in the form of a table, they are the tags of its row, and the **+** at the end adds one. Two tags that exclude each other say why (_not with Unique_, _not with a list_). Changing the type opens a popover from the type itself.

On a narrow window, the buttons of a column move into its **⋯** menu (**Actions of** and the column name).

A relation says **On delete**, in the table form and in the type popover: **Refuse** (the row cannot be deleted while another points at it), **Delete these rows too**, or **Empty the field**.

A row that points at another is named by a column whose name tells rows apart (name, title, email…), alone. Without one, it is named by the start of its key, beside the text.

## Uniqueness, indexes and rules

- **Uniqueness and indexes** covers several columns: _Unique over name, city_ forbids two rows with the same pair; an index makes searches faster. The order of the columns is that of the index.
- A uniqueness over a text column, even a single one, can also ignore letter case, with the option **Ignore letter case** (a tag of the column, offered once it is Unique): `Ann@x.org` and `ann@x.org` are then the same value, and the second is refused. The value is kept as typed. A step that looks a row up by this column still compares it exactly, and an insert that updates cannot use it as the column that finds the row.
- **A constraint over the row** compares columns, such as `value.maximum >= value.minimum * 2`. It takes numbers, text, `+ - * / %`, comparisons, `&&`, `||` and `!`.

## Delete

> Deleting a table or a column deletes its data as soon as the migration is applied. Changing a type may change values for good: a decimal made an integer is rounded, a text longer than the new length is cut. The commit window says so first.
