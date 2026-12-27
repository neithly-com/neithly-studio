# 0100. Table types: extensions work on the project's own tables

Date: 26 December 2026. Status: accepted, being built (#1579).

It replaces the points of ADR 0069 that make `auth_users` the only table of people,
and the points of ADR 0092 that key roles by an identifier with no foreign key. The rest of both stands.

## Context

The tool creates the table `auth_users` and copies each caller into it at their first call. Roles,
profiles and groups hold the same identifier as text, with no foreign key. A project that already has
its own table of people (`clients`, `members`) ends up with two, and has to link them by hand.

What is wanted: a project says which of its tables holds the people, and every extension works on
that table. Nothing is copied behind the developer's back.

## Diagram

```mermaid
flowchart TB
  subgraph before["BEFORE"]
    direction LR
    b1["Basic Auth, GitHub Auth<br/>a table of accounts each"] -->|"copied at the first call"| b2["auth_users<br/>table imposed by the tool"]
    b2 -.->|"same id, no link in the database"| b3["Roles, profiles, groups"]
    b4["Your table clients"] -.->|"yours to link"| b2
  end
  subgraph after["AFTER"]
    direction LR
    a1["Basic Auth, GitHub Auth<br/>keep the password, the GitHub account"] ==>|"foreign key"| a2["Your table clients<br/>type: Users"]
    a3["Roles, profiles, groups"] ==>|"foreign key"| a2
    a4["Your own sign-in"] -->|"says who calls"| a2
    a5["Delete a row of clients"] --> a6["Its accounts, roles, profiles<br/>and groups go with it"]
  end
  before ~~~ after
```

## Decision

### A type says what a table is for

- A table may have one type. A type names what it needs; the developer matches each need to one of
  their columns, under any name, or lets the tool create it.
- The tool brings one type, **Users**. It requires the **identifier** only, and takes an optional
  **display name** made of one or several columns, in order.
- A type says whether it is for **one table** of a project or for **several**. Users is for one. An
  extension chooses for its own: Groups is for one, « Belongs to a person » for as many as wanted.
- The list of tables shows the type of each table; its tooltip says where it comes from, the tool or
  an extension.

### Written in one file of the project

```ts
// packages/db/src/table-types.ts
export const types = tableTypes({
  users: linked(clientsTable, {
    id: "id",
    name: ["prenom", "nom"],
    columns: {
      "neithly-com--basic-auth": { email: "courriel", blocked: "bloque" },
      "neithly-com--scope": { group: "equipe_id" },
    },
  }),
  "neithly-com--scope:groups": [
    linked(equipesTable, { id: "id", columns: { "neithly-com--scope": { name: "libelle" } } }),
  ],
});
```

The console edits this file, as drafts. A column that does not exist does not compile. A second
`users` does not compile either; a second table for a type made for one is refused by the check of the
project and at start. The package of the extension SDK in the project re-exports it through
one generated line, by a relative path: `@repo/db` already depends on the packages of the extensions,
and Turborepo refuses a cycle between declared dependencies. The file is therefore an input of the
tasks of that package, by a `turbo.json` the tool writes in it while an extension needs it. That package
has the root of the project as its `rootDir`: TypeScript refuses a relative import out of it.

### An extension asks for columns, under its own name

- A request has a key, a kind of data, whether it is required, and sometimes a meaning the tool knows, by its key
  (`blocked`). It is recorded under the key of the extension.
- Two extensions may be matched to the same column when the kind of data is the same. When it
  differs, the tool says so before adding and offers another column or a new one.
- An extension can neither make a column of the type itself required nor remove one.
- Removing an extension removes its matches. It never drops a column without asking. When its tables are
  kept, the tool writes the real foreign key in place of `link()`, since the file it came from is gone.
- An extension can bring a type of its own, named by its key (`neithly-com/scope:groups`), and use
  that of another. Two types of the same name
  stay apart, even when they ask for the same columns: a type is its extension and its name. Where a type is
  chosen, the extension is written beside its name; the list of tables shows it on hover.
- The guide for authors has them ask for a type before they make a table of their own, which is for what
  only the extension knows.

### What an author writes

```ts
export const people = users.with({
  email: column("E-mail", text(), { unique: true, ignoreCase: true }),
  blocked: column("Blocked account", boolean(), { optional: true }),
});
export const groups = tableType("Groups", {
  unique: true,
  columns: {
    name: column("Name", text()),
    parent: column("Parent group", self(), { optional: true }),
  },
});
```

- The author uses the keys they chose; the SDK reads the project's columns. `people.columns.email` is the
  real column, for a query of their own.
- `find` takes the id or one unique column, never two, never an empty value: it cannot fall back on any
  row of the table. `list` takes conditions and a limit. A condition or a write on an optional column
  linked to nothing throws; reading it gives `undefined`, and `has` tells.
- An id is text for the author, whatever its type in the database; one of the wrong form is nobody.
- A value may be `null`: a table that has rows gets its new columns optional, or the migration would pass on an
  empty Dev and fail in Production. « Required » says that a column must be linked, not that it is filled.
- The display name is read only: it may be several columns.
- `ignoreCase` compares in lower case. The tool adds a unique index on `lower(column)`. Rows that
  already hold the same value are met by the migration that creates the index, as for any unique column, and
  adding the extension does not look for them; `find` throws rather than pick one of two rows.
- Every function takes the database it is given: a transaction is passed along like any `db`.
- The key of the extension is written by the tool as it installs, like the prefix of its tables.
- The tool reads what is asked from the code without running it, and `extension build` puts it in the plan
  (operations `type` and `people`): a type is known by its file, `groups.type.ts`. What it cannot read
  is refused by `extension check`. The points `db.types@1` and `db.people@1` take them.
- Adding the extension is refused while a type for one table has none, or a required column is matched to
  nothing. A type for several tables may have none, and so may a type an extension can do without (below).
- An author tests with `testTables`, which gives tables the types as a project does.

### A type an extension can do without

Settled on 27 December 2026 (#2377), for the memberships of Scope: a project where each person has one group
has no such table, and should not make one for the extension.

```ts
export const memberships = tableType("Memberships", {
  unique: true,
  optional: true,
  columns: { person: column("Person", people.link()), group: column("Group", groups.link()) },
});

const rows = memberships.table();
if (!rows) return []; // No table of the project has the type.
return rows.list(db, { where: { person: person.id }, limit: 100 });
```

- **The table is one thing to ask, once.** `table()` gives the rows of the table, with `find`, `list`, `update`, `has`
  and `columns`, or `undefined` when no table has the type. It is what `tables()` is to a type for several, and
  the code does not compile until it handles a project that has none. A type that is required keeps its writing.
- **Adding the extension asks nothing** while no table has the type, and is not refused. The developer gives the type later,
  in the form of a table (« Table type »), as for a type for several tables; from then on its required columns are
  required. A table that has the type already is asked only for what it lacks.
- `optional` is `true` or left out, and only beside `unique: true`: a type for several tables may have none already.
- **Nothing points at it**: `link()` to such a type is refused by `extension build`, in a table and in a column asked for,
  since a table would have a column or not by what the project marked. It may point at a required type, at the people
  or at itself (`self()`).
- A screen that reads the type (`docs/dev/extension-screens.md`) shows no row, and `typedTable` says that no table has it.
- The plan and the lock say `optional: true` on the type, and nothing when it is required: the plans already built do not
  change. The points and the version of the lock stay, since no released tool reads types yet.

### The labels of a type in the language of the console

Settled on 27 December 2026 (#2410): « Groups » and « Parent group » stayed in English in a tool shown in French.

```json
// locales/fr.json of the extension
{
  "types": {
    "groups": { "label": "Groupes", "columns": { "name": "Nom", "parent": "Groupe parent" } },
    "users": { "columns": { "email": "E-mail" } }
  }
}
```

- **By key, in the `locales/<language>.json` the extension has already**: `types.<type>.label`, and
  `types.<type>.columns.<need>` for a column. `<type>` is the name of the file of the type, `<need>` the name the code
  gives the column. `types.users` holds what the extension asks of the people; the name of that type is the console's.
- **The string in the code is the default**: a language with no file, no key or a file that cannot be read shows it, not the
  English file. It stays required.
- **Neither the plan, the lock nor their versions change.** The server reads the files each time it says the types: those of the
  version being added in the preview, those of the branch with its drafts for a table. It gives the label as written and,
  beside it, `labels`, by language, absent when there is none; the console picks. A plan already built is
  translated once its extension has the keys.
- They are read whatever the signed registry says of the extension: plain strings, never markup, as for a removal.
- `check` takes these keys as said while the type and the column exist, and refuses the others, as for any
  translation that nothing says any more.
- The name of an extension is never translated.
- The sentences of a refusal (« Choose the column of … for … ») still say the label as written: the server
  reads their values back from an English sentence.

### The type of another extension

- An extension shares a type through its `public.ts`; the other imports it and may ask for more columns
  with `with`. The import makes it required, so removing the first is refused while the other is there
  (ADR 0091). The table is matched once; the add window asks for the new columns only.
- With `optional()`, every column asked for must be optional, since ADR 0091 lets such an extension come
  and go without changing what was installed. No `link()` to such a type, for the same reason: a table
  would have a column or not by what else is installed.
- Removing the extension that brings a type removes the type and its matches. The columns, their values
  and the table stay in the project.

### The tables of extensions point at the person

`people.link()` gives a column of the SQL type of the matched identifier (`integer` for a
`serial`, `bigint` for a `bigserial`), with a foreign key `ON DELETE CASCADE`. Deleting a person's row
deletes what the extensions hold about them. An author may ask for `SET NULL` instead, and for nothing else:
`RESTRICT` would let an extension stop the project from deleting its own rows. A role can no longer be given to someone who has no row:
create the row first.

### Signing in

- **Basic Auth 2 and GitHub Auth 2** keep their secrets and external accounts in a table of their
  own, linked to the person. The password is never in the project's table; the e-mail is a column of
  the project's table: required and unique for Basic Auth, optional for GitHub Auth.
- **The row is created by a workflow of the project**, « New person », shared by every way to sign in. The
  tool writes it once, at the first add; it is then the project's, never touched by an update, and it stays
  when the extension goes. It adds the row and gives its id. A required column the workflow does not fill
  is an error on its block, so that it is seen before it is deployed. A session whose person no longer
  exists gets 401.
- **It runs in the request, in the transaction of the sign-in**: the row, the password and the account of
  GitHub are written together or not at all. It never runs as a durable run, which would keep its input.
- **The password never enters the project's code.** The extension keeps the route, the check of the
  password, the limit of attempts and the refusal of an address already known.
- **A sign-up takes only the fields the workflow declares.** Any other, such as `role`, is refused.
- **Sign-up with an e-mail already in the table is refused**, since Basic Auth does not verify addresses.
- **An access link** lets a person who has a row choose their password: people who were there before, those
  an admin adds, and a forgotten password. It works once, for 24 hours, and only its hash is kept. A
  block gives it to a workflow, which sends it; the row of the person in the console has the same
  action, in a tab of its own where each extension has a line, asked again by the name of the environment
  where it is protected. The value of the block is
  masked in the journal of the run, and no public route returns it.
- **GitHub Auth** links to an existing person only when GitHub says the address is verified and the person
  has no other way to sign in. It gets the setting Basic Auth has, to let new people in or not, and takes
  a lock per account of GitHub, so that two first sign-ins at once make one person.
- **The row is never written after its creation**, but for `blocked`.
- **A sign-in of the project's own** is one function that returns the identifier of the caller. It
  counts as a provider of `auth.user@1`, so Permissions works with it.
- **Who may enter is what the table says**, whoever asks: the runtime of the extensions checks the row before
  their routes and before the guard of the project, so one whose row is refused
  does not enter a project whose guard is older than the types either.
  Only the extensions that ask for the type sign people in there: the id 5 of one that keeps its own accounts
  is not the row 5 of the project. The version 1 of the sign-in extensions therefore needs `auth_users`:
  the preview warns that such an extension lets no one in beside a table of the project. Once no extension asks for the type, the table
  only says what it is for, and the people are those of `auth_users` again.
- **Blocked**: a caller is refused when any column matched with the meaning `blocked` is true. A request has
  that meaning by its key, `blocked`, on a boolean column: nothing more for an author to write. The
  action of Production that blocks a person writes all of them. With none matched, that action is
  not shown.
- **The identifier of a token** is text. It is checked against the kind of the column before the
  query, so a malformed one gets 401 rather than an error of the database.

### An action of an extension on a person

Such as « Create an access link », in the tab « Extensions » of the row. Its warning has two authors:

```ts
export default action(
  "Create an access link",
  {
    on: people,
    allows: [
      "Whoever opens it enters the account and chooses a new password.",
      "It works once, for 24 hours.",
    ],
    keeps: ["The current password, until the link is used."],
  },
  async ({ row, db }) => createLink(db, row.id),
);
```

- **The author writes** the name of the action, what it allows and what stays: only they know what their code does.
- **The tool writes and imposes** the rest: the name of the extension, the environment, the name to type to
  confirm, that only an Admin of the tool may do it where the environment is protected, and that it is noted under their name in the
  activity. An author can neither change nor remove any of it.
- An author who writes nothing gets a general warning: the action comes from this extension and acts on the
  account of this person. An action is never shown without a warning.
- The text of the author is shown as plain text, never as Markdown or HTML, its length limited (checked when
  the extension is, and cut again on screen), and set apart from the sentences of the tool.
- The server checks who may do it and writes the activity, before the code of the extension runs.

How it is built (#1956), revision 31 of the admin API:

```mermaid
sequenceDiagram
  actor A as Admin of the tool
  participant T as Neithly Studio
  participant P as API of the project
  participant E as Extension
  A->>T: Opens the row of a person, tab « Extensions »
  T->>P: GET people/extensions
  P->>E: What do you know of them?
  E-->>P: « No password », and its actions
  P-->>T: One line per extension
  A->>T: « Create an access link », types « Production »
  T->>T: Checks the role, writes the activity
  T->>P: POST people/actions
  P->>E: Runs the action on the row
  E-->>A: The link, shown once and kept nowhere
```

- **Two hook points, not a new kind of operation**: `api.person-status@1` (`hook.personStatus`, in a `*.hook.ts`)
  and `api.person-action@1` (`action`, in a `*.action.ts`). The permissions, the add window and the lock treat them as
  any hook, so the format of the lock does not change.
- **The names stay** `action`, `on`, `allows`, `keeps`. An action gives back `status`, `detail` and `copy`, the value to
  copy. `throw error(…)` refuses with a sentence for the person who asked.
- **The texts come from the application that runs**, not from the branch: what is shown is what the code deployed there
  does. They are written as a string or `{ en, fr }`; `locales/` does not translate them.
- The name in English makes the address of an action, so two actions of an extension have two names: `build` says it.
- **Every API of the environment is asked**, where a read of the data asks one: each runs its own extensions. An action
  goes to the API that said it. An extension of two APIs is shown once, and an API that does not answer is named.
- **Protected, not named "Production"**: the server asks for an Admin, signed in without an API key, wherever the
  environment is protected. Elsewhere it takes whoever may write the rows. The line of the activity has the action, the
  extension, the id of the person and the place, never what the action gave to copy; it goes when the extension refuses, and
  stays when the answer is lost.
- A developer reads the names of the admins there, and nothing else of them: the console says whom to ask. A reader, who
  runs no action anywhere, reads none.
- An action has 30 seconds, where a read has 5: its code may call another service, and what it gives to copy is lost with
  the answer.
- **In Local** the browser calls the project itself, so the activity of the tool has no line, and a protected Local runs no
  action: nothing there checks who asks.
- A status that fails or takes more than 3 seconds says so on its own line, and hides no other.

### Existing projects

Nothing moves. While no table has the type, `auth_users` holds the people, as if it had it; it is written in
`table-types.ts` when an extension that asks for the type is added and the developer chooses that table. With it, a caller is
still copied there at their first call, and its `role` still read. Versions 1 of the sign-in extensions keep working. Version 2 fills its link to the person
once per environment, at start, in a transaction that leaves a mark in the database, as Permissions did for the
old roles.

## Before the release, and after

Settled on 26 December 2026.

| Before the release                                                                                        | After                                         |
| --------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| Type Users, matching, label in the list of tables, add window; a type shared through `public.ts`          | "Blocked" read from a date or a reversed flag |
| `link()` with its foreign key; tables of the four permission extensions                                   | Import of existing password hashes            |
| Workflow « New person », access link, Basic Auth 2, GitHub Auth 2                                         | Several tables of people                      |
| Types of an extension, for Scope: shipping its own table of groups first would mean moving its rows later |                                               |

The format carries the types of extensions from the start, so adding Groups later moves no data.

## Rejected

- **Keep `auth_users` and synchronise it** with the project's table: two copies of a person, and each
  extension has to take part in every deletion.
- **Impose a table with fixed column names**: it does not fit a project that exists already.
- **Put e-mail and blocked in the type itself**: a project with its own sign-in may have neither.
- **Ask, column by column, who fills the required ones at sign-up**: a form that guesses at the rules of the
  project; the owner refused it. The workflow says the same in a place that can hold any rule.
- **Put the whole sign-up in the workflow, password included**: a durable run would store it, and an edit
  could drop what protects the route.
- **Look for duplicates in every environment before adding an extension**: they matter when the index is
  created, and « Fix the migration » (ADR 0087) is where the rows that refuse a migration are shown.
- **Write the type in the file of the table**: closer to the table, but the tool would have to scan
  every table to find it, and nothing would stop two tables from claiming it.
- **Let a type an extension can do without answer like a table with no row** (`find` gives nothing, `list` is empty): a
  write would still have to fail, and a table forgotten would look like a table that is empty.
- **Use a type for several tables where one may be missing**: it can be given to two tables, which the extension would
  have to choose between.
- **Offer that type in the add window, as « optional »**: one more question to someone whose project most often has no
  such table. It would need a field in the preview; the form of the table and the screens of the extension say it.
- **Translate the labels by their text**, as ADR 0099 does for a block: « Name » or « Parent » is one word for several
  things, which another language may say in two ways.
- **Write the translated labels in the plan and the lock**: a change of format, and every plan to build again, to keep a copy
  of files the project has.
- **Have the console read them with the texts of the screens**: those of an extension that is not official are not sent, and
  one being added is not on the branch yet.
- **Views or triggers over the project's table**: hidden behavior, and hard to follow when it fails.

## Consequences

- The engine must let an extension call a workflow of the project and wait for its answer in the same
  transaction, and lend that transaction to the blocks of extensions. Neither exists today.
- An extension wrote only in its own package (ADR 0051). The workflow « New person » is the exception: the
  lock says it was written, so that it is not written twice.
- Giving the type to another table once extensions hold data about people is a migration that
  PostgreSQL refuses when the identifiers do not match; no row is lost. The tool warns first.
- With a table other than `auth_users`, roles need the Permissions extension: there is no `role`
  column to fall back on.
- `auth_users` is named in the console (people, test mode), the guard and the
  admin API of generated projects, and the Permissions extension. All of them read the type instead. The element index still
  warns of code that writes `auth_users` alone: the rows of a table of the project are for its own code to write. The admin
  API says which table holds the people and by which columns (revision 30, `tables[].people`): the console asks
  it rather than know a name. `auth_users` is assumed for a project of an older revision only.

## What was checked

On PostgreSQL 16, with identifiers in text, UUID, `serial`, `bigserial` and `varchar(36)`: the column
gets the right type and foreign key, a second generation finds no change, deleting the person deletes
their roles and profiles, and a role for someone who does not exist is refused.

A trial of the writing, typed and run on those five kinds of identifier: sign-up, sign-in, access link used
twice at once, roles, groups, a type for several tables, a column asked by a second extension, and a
workflow that fails and leaves no row. An insert that names a person of an uncommitted transaction from
another connection is refused, hence the lent transaction.

A whole generated project, with an extension added then removed: its checks pass, the tables point at
those of the project, a change of a table runs the checks of the extensions again, and the removal leaves
no migration to make. `check-project` runs it on PostgreSQL, but for the removal.
