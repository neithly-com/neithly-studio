# Projects and repositories

A project is one git repository. The tool keeps its own copy of it, with or without a remote.

## Banner and icon

A project page can carry a banner: a band at the top, which is an image or a colour of the palette.
Set it in **Project settings**, in the **Appearance** card: **Choose an image** (PNG, JPEG, WebP or
GIF, 2 MB at most), or pick a colour below it; **Remove the image** takes it away. The icon of a
project can be an image too (256 KB at most, square): it takes the place of the icon of the set on
the card, the page and the sidebar. SVG files are not taken.

## The settings

The settings of a project, of an environment and of an application are cut into cards, one per
subject (identity, appearance, branch…), in one centred column. The colour and the icon show
their result as you choose them. Anything that deletes or discards asks first, and says what is
lost (red), what to check (amber) and what stays (green).

## The projects page

The home page lists the projects as **Cards** or as a **List**. A card shows its environments on one line: those the project deploys, three at most (Local, each person's own, is left out), then **+N** to the page of the project, which shows them all; each mark turns while its state is asked, then shows it. The list is one table: a project per row, a column per environment so that the states line up (a word and an icon, a dash when nothing is deployed there), when it was opened here, and the ways to its editor, the runs of its Dev and its settings. The choice is kept in this browser. Search, tags and group narrow both views.

## Applications

Each folder of `apps/` is an application. An **API** runs NestJS and the workflow engine, or
FastAPI; a **website** is built with Vite. A project holds 12 at most. The project page shows each application in each environment: the head of an environment gives its name (a link to its dashboard), its state in a badge beside the name (its sentence in the tooltip), the branch it follows and a lock when it is protected; an API shows the commit it runs, linked to its page at the host of the remote when the tool knows it, and when that commit was made, on the same line, when the repository has it. Each environment starts with a colour and an icon of its own, so that they never look alike: Local green with a laptop, Dev blue with code, Staging amber with a flask, Production pink with a rocket. Change them in its settings.

Add an API from the project page, or with **New application**, under the applications in the sidebar once the project has a repository: it goes into your changes, as drafts, and exists once committed.
Choose its model: **NestJS**, with workflows, events and tables, or one an extension brings, such
as **FastAPI**, in Python (import it first, see [Extensions](projects.md#extensions)), with its health, its admin API and its logs, which reads the tables of
the project through SQLAlchemy. Workflows and events stay in the NestJS APIs.
The page of each application names its framework, as its code says it; a FastAPI one has no tab
Workflows. Its **Settings** tab, opened by the gear of the application on the project page, changes its name and its group (chosen in the list, or **New group…** names another; a group exists while an application is in it); its folder and its type are read from the code. A website, or an application that is not running, has no tabs: its settings are at the foot of its page.
Committed on the branch of Dev, it runs there at once, before any merge. Deleted on that branch, it
stops there, and stays in the project as long as the default branch has it.

To take an application away:

1. In the **Settings** tab of the application, under **Danger zone**, choose **Remove…**. The deletion
   of its folder goes into the changes of the branch of Dev.
2. Commit it in the editor, then merge it into the default branch.
3. Back in the same place, **Delete…** then makes the tool forget its addresses and its keys, and
   leads back to the project.

The tool also finds the applications that you add to the repository yourself. It reads them on the
default branch and on the branch of Dev. When it does not recognise a folder, it says why in the
project settings.

## Tags and groups

In the settings of a project, **General** holds what its card on the home page says: a description,
tags and a group. Each tag is a chip in the tags field: type it and press Enter or a comma to
add it, and its red trash button (or Backspace in the empty field) takes it off. While you type, the
tags that other projects already use are proposed under the field, so that one word is written one
way; a click or Enter takes one. A group is chosen in a list of the
groups that exist, or **New group…** opens a field to name another.

## The project menu

The project menu of the sidebar lists the five projects opened last, those of a group under its name, and opens each on the environment you last used in it. **All projects** leads to the others.

## Extensions

An extension teaches the tool a new kind of application, such as FastAPI in Python. It is
installed once for the whole instance, and every project can use it. The tool comes with none:
NestJS and Vite are its own, and every other kind, the official ones included, is imported from
GitHub. The official extensions are in `neithly-com/nocode-platform-extensions`.

- **Extensions**, at the bottom of the sidebar, shows every extension of the instance as a card:
  who stands behind it (official or community), what it brings, its version, and how many
  applications use it. With a project open, those its applications use come first. The cards of an
  application type all share one colour, those of a module another, whatever the language. A card
  opens the **page** of the extension, with its own address and tabs: its documentation and
  screenshots, what it brings, its versions, the applications that use it, and its source with its
  removal.
- **Discover** is the marketplace: the extensions listed in the public registry
  `neithly-com/nocode-registry`, found by a word or by who stands behind them (official, verified
  by the registry, community). Open one to see its page: what it asks for (tables, routes,
  variables, addresses), its versions, its screenshots and its README, in your language when it has
  one. **Install**, at the top of its page, takes the newest version your tool accepts, without typing a repository; when
  the newest needs a newer tool, the page says so. An extension installed by **Import from GitHub**
  instead is marked **Not listed**: nobody checked it. A version the registry revokes is marked on
  its card, and its page asks to update it.
- A **module** is an extension of another sort: instead of a kind of application, it adds code to
  the applications of a kind (NestJS), such as routes, tables or a way to sign in. Its card names
  the kinds it adds to.
- The nodes a module brings are called from the code of a workflow as typed functions, by the name
  of the module: `BasicAuth.hashPassword({ password })`, with
  `import { BasicAuth } from "#src/extensions"`. The tool writes that file and
  `packages/extension-sdk` again on each change of an extension: do not edit them. Steps that still call
  `runExtensionNode(…)`, the older form, are turned into these functions in the same branch when the
  tool can tell they mean the same; the others keep working as they are.
- With a project open, the page of a module offers **Add to the applications of** the project:
  pick the branch (the one the editor opens on, by default), the applications (those of another
  kind are greyed out) and its settings, and the dialog shows what it would write: files, tables,
  routes, variables. The code of the module goes to `packages/`; the applications are the ones it is
  wired to. Before the first add, the tables it brings can be renamed, and each of their columns:
  only the names in the database change, the code of the module keeps working, and an update keeps
  your names. It is added on a new branch made from the branch you picked, `ext/<owner>--<name>`,
  which you review and merge from the editor like any branch: its routes and variables are on your
  branch only once merged. Once there, its tables and the routes of the API's Routes tab wear a tag
  with its name; the others are the project's own.
- **A module is refused**, before anything is written, when it plugs into something the application
  does not have, or when another module of the same application already answers one of its routes.
  The dialog names the route and the module: give that route another path from **Routes** of the
  module already there, merge that branch, then add the other. The same goes for a new path that
  another module has.
- A module already on the picked branch opens with its applications and settings: the same
  dialog updates it to the version of the instance, or applies new settings. A file you changed
  keeps your change where the new version leaves it alone; where both changed the same lines, it is
  written with both, between conflict markers, and the dialog lists it: settle it in the editor
  before you merge the branch.
- **Remove from** the project, at the bottom of the same dialog, takes the module away on a new
  branch, `ext/<owner>--<name>-removal`: its package and what links the project to it. Its tables
  stay, with their rows, so that adding it again finds them. To delete them too, tick the box and
  type its name: the next migration drops them.
- **Routes**, beside it, changes the path, who may call (anyone, the key of the API, a user signed
  in) and the rate limit of each route of the module, on a new branch `ext/<owner>--<name>-routes`.
  A field left blank keeps what the module says. These changes live in `nocode.extensions.json`, not
  in the files of the module: an update keeps them, but for a route the new version no longer has.
- **Import an extension** reads a public GitHub repository, such as
  `neithly-com/nocode-platform-extensions`, at its latest version or the one you choose, and lists
  the extensions it holds, each by its folder (FastAPI is `app-kinds/fastapi`). Pick one and
  install it. An extension is known by its owner and its name (`neithly-com/basic-auth`): two of
  one name from two owners are two extensions. One that needs a newer version of the tool, or
  brings an application type whose name another extension brings already, cannot be installed:
  the list says why. When an earlier version works with your version of the tool, the list
  offers it, and **Update** on its card does the same.
- Open a card to see its detail: the tools it downloads on first need (Python, uv…), where it comes
  from, the applications that use it. When its repository has a newer version, **Update** installs
  it: the applications already made keep their code.
- **Uninstall** is refused while an application uses it: remove the application first. The tools
  it downloaded are removed with it, unless another extension uses them.
- An application whose extension is not installed is named by its family alone, and Dev does not
  start it: its deploy says so. Import the extension again to run it.
- To write a module of your own, `pnpm nocode extension init <folder> --id <owner>/<name>` starts
  one. `pnpm nocode extension build` writes its plans from its `extension.ts`, and
  `pnpm nocode extension check` says what is missing before you publish it: a description, a
  license, a README, a 256 × 256 PNG icon, plans out of date, a permission not
  declared, something it plugs into that its applications do not have.

## With or without a remote

Without a remote, the code lives only in the tool: [back up its volume](installation.md#back-up),
or download the code from **Project settings › Repository**.

To link a remote, create an empty repository at your host, and a token that can read and push. Give
both in the settings: the address in its field, the token once, in the dialog of **Give the token**.
The address is `https`, without credentials: the token is encrypted and never shown again; the form
says only that it is given. **Replace the token** opens the same dialog.

Once linked, **Connection** says whether the repository answers with the token: connected, the token
refused (replace it), or the repository not answering. It is asked each time the tab opens, and again
with the button beside it. It checks that the token reads the repository; a token that may read but
not push passes it, and the first push says so.

You can also start a project from an existing repository, made by the tool or written by hand with
its [conventions](your-code.md#conventions).

At the top of each page of a project, a badge says whether the execution server answers, and another
whether a remote is linked. A click on the server's badge shows the default branch, the number of
branches, the remote and when it was last read, with a link to the repository settings.

## Branches

| Branch    | Followed by   | Where its changes come from |
| --------- | ------------- | --------------------------- |
| `dev`     | Local and Dev | Your commits                |
| `staging` | Staging       | A merge of `dev`            |
| `main`    | Production    | A merge of `staging`        |

This is the default. The branches are created, downloaded and deleted in the editor, from its branch
menu ([Merge branches](editor.md#merge-branches)), not in the settings. Change the branch of an environment in its settings (**Environment settings**,
in the navigation). The branch of a
**protected** environment is read-only in the editor.

With a remote on GitHub or GitLab, **Project settings › Repository** also says, for each environment
branch, under its own answer, whether the host protects it: the tool asks the API of the host, with the token of the
remote, and never changes a rule there. A branch the tool protects and the host leaves open is
flagged, since the host is where a push is refused. A token that cannot read protections shows
"Host: not read", with the reason; other hosts show nothing.

## Merging branches

The tool has no merge requests: a branch is merged into another from the editor, with git, and a pull
request, if you want a review, is opened at your host (GitHub, GitLab…). See
[Merge branches](editor.md#merge-branches).

The merge says what it does to the rows already there, names each application it removes from the
target (without its `package.json`, the tool no longer builds nor deploys it), and waits while the
tool writes the migration of the last commit. When that migration could not be written, because the
tool needs to know whether a column was renamed for example, the merge is refused into the branch of
a protected environment; into another branch it stays possible, and the question follows the code
there. A merge deploys nothing by itself: your hosting does, as it follows the branch.

## Updating the code of the tool

A project holds its own copy of the workflow engine and of the admin API. When the tool brings a new
version of them, the **Update** tab of **Project settings** offers the update. It comes as a branch
to review and merge, and keeps what you changed.

The tab compares the branch Dev runs as it opens (choose another above). It says when the tool last
wrote its code there, and whether the branch is up to date. Before the branch is made, it says what the update touches, by kind of file (the workflow
engine, the admin API, database migrations, configuration, other files), since when the project has
not had the tool's code, and, for each kind, what taking it or not means. It flags a higher risk when
files were changed by you and by the tool, or when a database migration comes with it. The risk comes
first, in an amber block; each kind of file is a card you open to read what taking the update or not
means; the files to settle are cards of their own, each saying whether it is settled.
