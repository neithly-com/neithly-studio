# Interface conventions

Every page and control of the console follows these rules, so that the same thing looks and
behaves the same everywhere. They apply to new and changed code; an existing page that differs is
brought in line by a task of its own, not in passing. A pattern that none of them covers is asked
before it is built, then added here.

The [README of the console](../../apps/web/README.md) says how pages load, fail and validate their
forms; this guide says how they look and respond.

## Pages

- The user guide is read as a documentation site: its contents and search at the left (a drawer on a
  phone), the page in the 45rem column (675 px), its sections at the right, previous and next under it
  (`components/guide/`).
- The contents of the guide have a tab per part (Documentation, Guides, Reference) above the search.
  A part is cut into groups with an icon, folded but the one of the page read; their pages hang from
  a hairline, the one read with a bar in the accent colour. The reference has no group: each page has
  its icon. A long title wraps. The search lists what it finds page by page, with the part of each
  page, two lines of each passage, and how many there are.
- A screenshot of the guide takes the width of the text, never more than half its size in pixels,
  and opens whole over the page once pressed (`components/guide/guide-image.tsx`).
- A list page has three rows, each aligned on one grid: the title, the search (it takes the free
  width) and the views; then the filters, as chips, as on the runs page; then the data (table,
  cards or anything else). The runs page is the model, and `ListHead` and `SearchField`
  (`components/list-head.tsx`) draw it for every list: Projects, Workflows, Events, Flow, Runs. The
  title stays through loading, error and empty states, which each say their own sentence under it.
  The filters are always `FacetMenu` chips (single or several values), never a select, a group of
  toggle chips or a "Show all" button: each chip has its own cross. The views switch beside the
  search is a default-size `Segmented`, as tall as the search and the action.
- Above a list, every control is 30 px tall (the default size: search, chips, views, actions), in
  every list and toolbar of a list, and the title and the icons sit on the same middle line as the
  controls beside them. 24 px is only for the controls inside the rows and the header of a dense
  table. There is no third height, but for a list set in a line of text ("Linked by [and]"): `compact` on `Select` and `Combobox`, 24 px with a mouse and 44 px under a finger. A page title is a line of 30 px with a mouse, controls beside it
  or not, so that it does not move from one page to the next.
- A table is drawn on the base of `components/table/` (`TableFrame`, `HeadCell`, `RowHead`, `Cell`, `useTableWindow`), never on a bare `<table>` and its own classes: the frame scrolls sideways inside itself and never the page, the name of the row is frozen at the left (at most 7.5 rem on a phone, with a 1 px line), a fade and an arrow say that columns are left, and the frame takes the keyboard when it overflows. Column titles stay in view only in a big table, whose frame scrolls itself (`room="window"`). The name of a row is 176 px wide and a title stands at the foot of a cell 3.5 rem high; the names of rows and of tables are in code type. A long name of a row and a title wrap (a title is cut at three lines); another text is cut with `CutText`. The other tables move onto the base one by one (#2398); a new table starts on it, and `pnpm hand-made-tables` (run by the tests) fails on a `<table>`, `<th>`, `<td>` or `role="table"|"grid"` written by hand outside `components/table/`, except the files of `scripts/hand-made-tables.json`, each with its reason, a list that only shrinks. Moved so far: the rights grid and the permissions overview, the list view of Projects, then the names of the columns of a module, the columns it brings, the input of a workflow an event starts, the inputs and the responses of a route, the parameters, the body and the responses of a route in the page of an API (`route-fields.tsx`: the three tables share the widths `FIELD_COLUMNS`, so a field, a type and its notes are as wide in each at any size of the page), the CSV of a file (only its row number is frozen, its frame scrolls itself, its columns are 10 rem at least, and a value is cut at its column, whole in its title), the preview of an import of rows (a value is cut at 12 rem, whole in its title) and the rows of a table of the database (a name of a column is cut at three lines, whole in its title, with the target of its sort button left whole; the boxes and the key, the first column shown, stay at the left, the key at most 7.5 rem on a phone; the widths stay those the viewer sets, 48 to 800 px, and an empty last column takes the room left; the titles stay in view from 400 cells, the rows of the table times its columns, as it is read by pages of 50), the branches of the environments (`environment-branches.tsx`: the environment is frozen at 11 rem, 7.5 rem on a phone, a branch is cut at 16 rem with its whole name in its title, the notes of the host wrap in their cell, the setting link scrolls with the rest) the columns of a table (`table-form.tsx`: the name of the column is frozen at 10 rem, 8 rem when the card is narrow, the options keep their tags, and the line that documents a column is one cell across the five), the fields of a schema (`field-table.tsx`: the name of the field is frozen at 11 rem, up to seven columns scroll inside the frame, a refusal is one line across them), the columns a table type asks for (`table-types/match-table.tsx`: what is asked is frozen at 10 rem, the table is 36 rem wide at least, and in a window it takes the ground of the window) and the emissions of the test dock (the dock scrolls itself, so the frame grows with its rows and the titles stay put; the time is frozen; the payload takes the room that is left, cut only when the frame overflows, 16 rem at least; an event name is cut at 11 rem, whole in its title), then the activity of the accounts (`accounts/activity-table.tsx`: five columns that keep their content's width, none frozen, so its frame scrolls on a phone; the four titles that sort are `HeadCell`s with `aria-sort` around a `SortButton`, its label cut at three lines with `clampTitle`, whole in its title). The services of a project (`project-services.tsx`: the service is frozen at 12 rem, the choice is 16 rem at least, the table is 40 rem wide at least) and the names an update takes out (`gone-names.tsx`: the name is frozen at 16 rem, what is lost is 16 rem at least; the section keeps the name of the table, and the stop of the frame bears the title of the column, so two regions never share a name). A table in a card takes the ground of the card by the CSS variable `--table-bg`: the frozen cells, the titles and the fade of `TableFrame` read `var(--table-bg, var(--background))`, and the card sets `[--table-bg:var(--card)]` (no option on `TableFrame`); a table not in a card sets nothing and keeps the ground of the page. A row that answers the pointer or a choice takes `ROW_STATES` on its `<tr>` (the hover colour, and the chosen one with `data-state="selected"`): it sets `--row-bg`, which every cell of the row paints, the frozen ones too, so the row is never cut in two; a row without it keeps the ground of its table. A table of an extension screen with no rows keeps its headers and draws one line under them, `EmptyRow`: "No rows yet." (`screens:table.empty`), a sentence in `text-sm text-muted-foreground` with no icon, the same for a reader and kept at the left edge of the frame when it scrolls. Never paint a frozen cell with `bg-background` by hand.
- An extensions list with nothing in it, or a catalogue that does not answer, says it with
  `StateBlock` (`components/load-state.tsx`): an icon, a title, one sentence and the ways out. A
  server of someone else that does not answer is not the viewer's mistake: grey, not red.
- A list whose items are compared on the same facts (the list view of Projects) is one table: a
  column per fact, so that states line up, a row per group with its name and count, a word and an
  icon per state and a dash where there is nothing (`components/project-table.tsx`). From 64rem of
  the page it is a table of the common base: the project is frozen at 20 rem, each environment is 8 rem
  at least, and the frame scrolls sideways, never the page. The name of a project and its description
  are cut with their whole value in the title; the tags stand on one line of 22 px, and one that does
  not fit is hidden whole (never cut in two) and read in the title of the list; a state icon keeps its
  16 px (`shrink-0`). Below 64rem of the page, each row wraps into a card and every state names itself
  (`components/project-list-narrow.tsx`).
- A console page whose environment gives it nothing to read shows one card under its title,
  `OutageCard` (`components/environment-outage.tsx`), from `outageOf` (`lib/environment.ts`). There
  are four states, each with one word and one icon wherever it is said (badge, cell, card):
  deploying, offline, unreadable, no application. A page never writes its own sentence for them.
  "Try again" only where it can change something (offline).
- An environment that answers but whose code declares no workflow is not an outage: the Workflows,
  Flow, Events and Runs pages say in their middle what the page needs and where the first workflow is
  made (`NoWorkflowState`, `components/no-workflow-state.tsx`).
- Every page that is not a list or a dashboard has one width, `PageBody width="form"` (a column of 45rem,
  675 px; its cards, `formContent`, 42rem, 630 px, about the column less the two 24 px gutters of the body), and
  is centred beside the sidebar. Sizes in `rem` are read at the console's root font, 15 px at the
  default text size (14 px small and 16 px large with a mouse, 15, 16 and 17 px on a touch screen): a figure in pixels in a
  mockup or a report is the `rem` times 15, never 16. A form in a tab of a wide page (an application's settings, an
  extension's tabs) takes the same column (`pageColumn.form`): a form is never stuck to the left. The exception is the settings tab of an installed extension, which the owner approved aligned to the left under the tabs (mockups R1 to R3): its form shares the left edge of the tabs and the title.
- A settings page is cut into cards, one per subject (identity, appearance, branch…), each with its
  title; a toggle with its explanation is a bordered row, the switch on the right. A text that only
  says what everyone knows (what an identifier is) is left out.
- The main action of a list ("New project") sits right of the search, never in the top bar.
- A detail opened from a list is a side panel. A list whose items have no detail says so; it does
  not open nothing. The exception is an extension, whose detail is long (documentation, images,
  versions): it is a page of its own, with an address and tabs (the owner's choice, R15 of the
  21 Dec feedback).
- Every panel that can change size is resized by dragging its border, and keeps its size.
- A page that waits for a setup (Local not linked, a project with no repository) shows that setup
  alone, centred in the page, with no page title; the dashboard of Local shows its steps, its other
  pages the way to it (`LocalGated`).

## Controls

- Every control is the console's own (`src/components/ui`): no tooltip, menu or select left to the
  browser. A tooltip, a popover and a menu are styled, and a popover points to what opened it.
- A choice in a list that grows with the project (events, tables, columns, workflows,
  applications, folders, the types of application with their description) is a `Combobox` (`components/ui/combobox.tsx`): the field is a search bar,
  the whole list when it is empty. A short fixed list (a role, a unit, an HTTP method) stays a
  `Select`. A branch is always a `BranchSelect` (`components/branch-select.tsx`), the list of the
  editor's branch menu; never a `Select` of branch names.
- Several choices among a list that grows with the project (the columns of an index, the values to keep, the applications of an extension) are a `MultiCombobox` (`components/ui/multi-combobox.tsx`): a search bar whose picks are chips, movable when their order means something. A list of loose boxes to tick is for a few fixed options, never for names of the code.
- The projects of a person or of an invitation are a list of boxes under a search (`components/people/access-fields.tsx`): whoever gives access must see what is given and what is not.
- An action the viewer may never do is not shown (their own removal, a project to create when they are not an admin). One that is only blocked for now stays, disabled, and says why.
- A reader sees all that a page holds and nothing that writes: a button, a menu entry, a hint or a card that only serves to write goes in `WritersOnly` (`components/writers-only.tsx`), or asks `useCanWrite` (`lib/rights.ts`); a field stays, disabled, for its value. The row "Read only" of the Activity menu says it once for the page: no page repeats it. A new control that writes adds its line to `read-only.test.tsx`.
- The options of one thing that are on or off (a column: optional, unique, private) are one field of
  tags (`components/column-options.tsx`), not a row of boxes: a tag that is there is on, its cross
  turns it off, and a list offers the others. One that cannot go with those on is greyed there with
  why, in a few words; one that does not apply is not listed. In a table, the tags alone and a « + »,
  with no field around them.
- Who may use a thing, among a few extensions, is a line of their tags, each pressed to allow or
  refuse it (`components/extensions/services/allowed-tag.tsx`): in its colour with a check, or struck
  through with a dashed edge. Its tooltip says what a click does, and nothing of a click to a reader.
- What is wrong with a field at once, with nothing to choose (no one answers, a variable has no
  value), is a `WarningIcon` (`components/ui/warning-icon.tsx`) at its right, never an amber sentence
  under it: its tooltip says it, at a press too, and it is a link where another page puts it right.
- A block that needs several fields (a rule, a constraint, an index) appears at once when its button is clicked, with all its fields; nothing is written while it is incomplete. It is given up with a red trash icon button. A check written in code is a code block over `value`, without `(value) =>`, that completes `value`.
- A window that creates something has no help text under its fields, and no box that lists what it
  writes. A field the viewer must fill carries the **Required** tag (`RequiredLabel`). A text stays
  only when it says what cannot be guessed (what else is added to the project). An error is said
  under its field, once, never before something is typed or sent. The buttons sit 24 px under the
  last field (`DialogActions className="mt-2"`).
- A dialog is never taller than the screen: its content scrolls inside it, and its buttons
  (`DialogActions`, `components/ui/dialog.tsx`) stay stuck to its bottom edge, so "Create" is never out
  of reach on a laptop screen. Every dialog is a `DialogShell` with `p-5`.
- A dialog has one of two widths, set by the `size` of `DialogShell`, never by a `max-w-` or `w-[` of
  its own: `standard` (the default) is 32rem, 480 px at the console's 15 px root font, for a
  confirmation or a short form; `large` is 48rem, 720 px, for steps, tables, trees, previews and cards
  (adding an extension, a new table or route, the actions on rows). Both stop 2rem short of a
  phone screen. A working window (jobs, changes, conflicts, problems, the palette) is not a form: it
  keeps its own width and is listed in `components/dialog-widths.test.ts`.
- Deleting or removing is a red trash icon button (`IconButton`), never a cross, and never with a
  "Cancel" beside it.
- What can be undone from the page happens at once, with no question: a toast says what was done and
  offers **Undo** for 8 seconds (a step deleted from a workflow).
- What cannot be undone (deleting, discarding a change) asks for confirmation first
  (`confirm-deletion.tsx` to delete, in two steps with its name; `typed-confirmation.tsx` for another
  action on a protected place, one dialog with its name to type; `asksName={false}` where the place is
  not protected). Every such dialog is built on
  `components/confirmation.tsx`: a heading with the icon of its risk and what it concerns in a chip
  (`ConfirmHeading`), then its consequences in coloured blocks (`Consequence`: red what is lost,
  amber what to check, green what stays, grey a note), then its buttons (`ConfirmActions`): never a
  wall of sentences. The heading and the buttons keep 24 px from the blocks, set once in the base.
- Several things to read before an action, whatever the window (what an extension brings, what a removal
  takes away, what a merge must settle first), are one `FoldList` (`components/fold-list.tsx`): a group
  for each kind, with its icon, its count and a chevron, and no coloured block. Two or three facts are
  plain lines, and one alone is a sentence with no frame. This replaces the coloured `Consequence` blocks
  of the confirmations above, window by window (#2311): a new window never stacks them.
- Replacing a draft saved elsewhere is asked like a deletion, and offers the way that loses nothing
  (merge) before it, in the notice and in the dialog (`saved-elsewhere.tsx`).
- A problem to put right before going on, in a drawer or a form (the required columns an insert lacks), is the `error` `Consequence`: the red block of a dialog with its circle, a sentence, the names as code chips and one button that opens what is left to fill, empty and marked, never a made-up value (`components/organigram/missing-columns.tsx`). Never a line of amber text.
- The files of a commit are grouped by folder, each one folded or open by a chevron at the right
  of its row (no word beside it, as in the elements), and a file with errors says how many; the
  errors are listed under the message with their file and line (`commit-files.tsx`,
  `commit-checks.tsx`).
- A read-only item shows a lock badge "readonly", not a sentence: the items of a list keep one
  height.
- Back and Forward move one screen at a time. Showing another object (a table, a tab, an opened
  run, event, extension or file) adds a history entry; typing in a filter, a search or a sort
  replaces the entry of the same screen (`replace: true`).
- Conditions joined by and or or (the condition of an If, the filters of the rows of a table) are
  drawn by `ConditionBlocks` (`components/ui/condition-blocks.tsx`): groups that nest, a grip to
  drag, a trash to remove; the fields of one condition are the caller's.
- A value among a closed list (an enum) is a chip (`ValueChip`), and one to choose among at most
  eight is a group of `ToggleChip` (`ChoiceChips`). What an extension brought into a project wears
  the tag of that extension (`ExtensionTag`). What a table is for is a tag too (`TypeTag`): its own
  name alone, who brings the type on hover; in a list where a type is chosen, its extension is
  written.
- A field that must be given, in a form built from what an extension declares, wears the word "Required"
  at the right of its name (`tag` of `ValueEditor`); no sentence under it says the same.
- What the extensions add to one object (what they know of a person, their actions) is a side of its
  panel, "Extensions", with one folded card per extension, the first one open
  (`components/database/person-extensions.tsx`), never a button of each in the panel or the table.
- A segmented switch between two views (form / code) takes the full width of its panel, and so
  does the choice of a setting in the drawer of a step ("If the step fails again", "No row");
  any other switch keeps its own size.
- A right click on a row of a table, a node or an item of a list opens the same menu as its "⋯"
  button.
- Dragging starts after a short press, 200 ms, so that a click is never taken for a drag
  (`usePressToDrag`, `lib/press-to-drag.ts`).
- A part dragged in the flowchart or the stack is faded where it was, a line shows where it would go
  and its block is lit. Where it cannot go, the line is red and the reason follows the pointer;
  dropped there, nothing changes. A finger scrolls the view instead, and has the menu.
- The errors and warnings of the editor are never banners above a file: the header counts those of
  the branch (`ProblemsMenu`, `components/problems/`), and its dialog lists them by file, the open
  one first, each file folding, each line a way to the place, with its fix as a button.
- A problem of the server (the disk almost full) is counted there in the editor, and elsewhere is a
  row of the Activity menu (`components/disk/`). Only a full disk, which loses what
  is typed, is a banner on every page: it stays at the top, and `--header-h` counts its height, so
  that nothing that fills the screen scrolls because of it.
- A message about something that ended (saved, failed) is a toast at the bottom right, which can be
  closed. A banner is only for a state that lasts, and has a close button when it can be ignored.
- What an assistant asks of the person of its key is a banner on every page, in the colour of what waits
  (`components/confirmations/`, ADR 0111), with one button to its dialog. The dialog is a confirmation
  (`ConfirmHeading`, `Consequences`): each warning in its block, as the console shows it to a person
  who does the same, then what is not touched, the key that asks and the time left. Its buttons are
  « Refuser », which has the focus, and « Autoriser… », named after the action, red when data is lost.
- An icon says what it does in a tooltip, `IconButton` or `Tooltip` (`components/ui/tooltip.tsx`), never
  in a native `title`, which cannot be styled and never shows on a touch screen. The lint (`react/forbid-dom-props`)
  refuses a `title` on any HTML element. The one exception is `CutText` (`components/ui/cut-text.tsx`): a text
  cut with an ellipsis, or a name that a test or a screen reader reads from its `title`, keeps its whole
  value there, which the layout check of the e2e looks for and a tooltip does not give. A popover opened
  from a button points at it with a notch (`PopoverPopup`, `NOTCH_CLASS`).
- Code is in colour wherever it is shown: the editors, the search results, the fenced blocks of a
  Markdown text (by their language), the JSON of a log line (`CodeTokens`). Chart lines that tell
  series apart take `theme.series`, never a status colour, which would say an outcome.
  A component owns the state of its notice and shows it with `useToast(key, toast)` (`lib/toasts.ts`);
  closing the toast, by hand or after 8 s (15 s for a failure), calls its `onClose`. Its region
  (`Toasts`) is a polite live region that is always in the page, so what is said in it is read as it
  comes: a notice that must be heard goes there, not in a region made with its text.
- A refusal (4xx) is amber and has its own count, never red nor in a count of failures. A screen that
  counts failures or starts adds the runs and the calls of the routes with `failuresOf` and `startedOf`
  (`lib/runs/calls.ts`, ADR 0074), never `recent.failed` alone.
- What acts on a whole panel is the `action` of its `Panel`, at the end of the line of its heading.
- A button says what it does: "Open test mode", not "Test".
- The « ? » of the header opens the section of the user guide about the page (`HELP_OF` in
  `components/guide/help-button.tsx`). A new page adds its line there. It sits at the right of the
  last crumb, never among the badges.
- The bar is never empty: a page with no parent (Projects, People, Account) shows its name alone,
  as the last crumb.
- Every page of a project has one « Activity » button in the header (`PageProjectActivity`,
  `components/project-activity.tsx`; the menu is `components/activity-menu.tsx`). It lists what the
  tool does and says that is not worth a badge: the repository (no repository, no remote, remote
  down, history rewritten, commits on the remote), Local in the desktop application, the disk, the
  role (« Read only »), and the jobs of the branch (checks, tests, packages, Dev; the migration too
  in the editor). Outside the editor they are those of the branch it opens on (`BranchActivity`,
  `startBranchOf`). A row is an `ActivityRow` (it unfolds what acts on it) or an `ActivityNote` (a
  link or one action). Both draw the state as a dot (red a failure, amber a warning, green what is
  well, a hollow circle what never ran, a spinner while it runs) and may carry at their right the
  button that puts it right (`LineAction`: « Run again », « Retry the installation », « Link a
  repository », « Run »); the editor's own « Run again » under an unfolded row gives way to it. The
  list goes from what fails to what is well. The execution server and the errors of the code keep a badge of their own,
  and the production mark and the page's actions stay beside. The button is grey; a row that
  failed counts on it in red, a warning in amber (`Activity · n`); a state that is only worth
  knowing, such as tests never run or no remote, fills the list and never colours it. A new status
  of the bar is a row, not a badge, unless the owner says it is important to see.
- A pane beside the explorer lays itself out by its own width (container queries, `@container`),
  never by that of the window: its side column goes under when it is narrow.
- The header holds the state badges, then what acts. The installer of the desktop application is
  in the preferences only. Local has no badge in a
  browser (it is greyed in the switch); the application says when it is not linked.
- The icon of the app is one file, `apps/web/public/app-icon.png` (the tab, the sidebar, the
  home screen), copied to `apps/desktop/build/icon.png`. It is provisional: replace both.

## Validated forms

The forms the owner has validated, with the component to take and one screen that shows each (the
screenshots are the real console, in French). A form not in this list is asked before it is built,
then added. The state of a line is said in a word at its right, drawn as a `Tag`
(see "A short label that is read, not pressed").

**A short label that is read, not pressed (a version, a state, a path).** `Tag`
(`components/ui/tag.tsx`): one height (20.8 px, a text line and its border), one radius
(`rounded-md`), one text size (`text-xs`), a 1 px border. `tone` says the state (`neutral`, `info`,
`success`, `warning`, `danger`, `primary` for the current or latest one, `production`; a tinted tone
is a light background and a border at 65 % of the tone, in both themes), `mono` is for what comes from the code, `icon` is drawn at 12 px.
A long text is cut and keeps its whole value. An enum value is a `ValueChip` (a `Tag` in mono); an extension is an `ExtensionTag`, a type of table a
`TypeTag` (a `Tag` with the `palette` of the extension). The **Required** mark of a field is not a `Tag`: it
is a field-label mark (11 px, outline), kept apart as the validated mockup says. What is
pressed is never a `Tag`: a choice is a `ToggleChip`, a link keeps a target of 24 px. A new tag drawn by
hand is refused in review. Reference: the versions of an extension.

![The versions of an extension: latest, revoked and installed as tags](../images/forms/tag-versions.png)

**A confirmation that lists what it takes away (several things to read).** `ConfirmHeading plain`
(the title and what it concerns, no icon disc), at most one sentence, then one `FoldList` with a group
for each kind (what is lost in red, what to check in amber, what stays in grey or green), then
`ConfirmActions`. The name to type and the password asked stay under the groups
(`TypedConfirmation`, `ConfirmDeletion`): no protection disappears when a window moves to groups. A
warning that must be heard keeps `role="alert"` and its colour. Reference: deleting a branch
(`components/branch-deletion.tsx`).

![Deleting a branch: its commits and its drafts, each in a group](../images/forms/confirmation-groups.png)

**A confirmation of two or three facts.** The same heading, then `FoldLines` (plain lines with the
state at the right, no group) and the buttons. Reference: removing a person
(`components/accounts/people-view.tsx`).

![Removing a person: two plain lines, what is removed and what is kept](../images/forms/confirmation-lines.png)

**A confirmation of one fact.** The same heading and one muted sentence, with no frame and no group.
Reference: unlinking the remote (`components/repository-settings.tsx`); giving up a draft is the same form.

![Unlinking the remote: one sentence under the title](../images/forms/confirmation-sentence.png)

**A group of lines with an action on a line.** A `FoldItem` has a name (as code when it is a file or a
table), a short note and, at its right, `end`: a plain button of the line ("See"), never a block of its
own. A group with nothing to say is not drawn, and a group of more than six lines folds. Reference:
deleting rows (`components/database/delete-rows-dialog.tsx`).

![Deleting rows: the rows deleted, and the rows that oppose it, with See on the line](../images/forms/group-actions.png)

**The red button of a confirmation** carries no icon, in any window of the console (the owner's choice,
27 Dec): the title and the groups already say the risk, and the word on the button says the act. The
button that opens the confirmation, on the page, keeps its own icon.

**A line that is settled by a choice.** One line (what is wrong, in a sentence), a button at its right
that unfolds the ways to settle it under it, each with a sentence and its own button: `Button`
`outline` `sm` with a chevron, `aria-expanded`, in `end` and `below` of the `FoldItem`
(`components/extensions/merge-fixes.tsx`, the extensions that contradict each other in a merge).

**A dialog in steps.** `Steps` (`components/ui/steps.tsx`) under the title, one step at a time, the
buttons at the bottom; what must be read before going on is a `FoldList` above the fields, in the first
step. Reference: adding an extension (`components/extensions/add-module-dialog.tsx`).

![Adding an extension: the three steps, and what to read before adding](../images/forms/dialog-steps.png)

## Status and colors

- One icon and one color per status, from one map, everywhere: lists, badges, charts. A status
  still loading shows a spinning icon, never the last one known. A job of the tool (a deployment,
  the checks, the tests) wears the icon of the run status of its outcome (`JobStatusIcon`), never an
  icon and a color of its own. A term and its value in a `<dl>` is a `Fact` (`components/ui/fact.tsx`).
- A page that lists consequences or conflicts puts the risk first, in a warning `Consequence`, and
  folds the detail in `<details>` cards (`Summary`), closed until opened. A conflicting file is a card
  with a status chip: an icon and a word, never a color alone (`conflict-files.tsx`).
- An image chosen by the user (a banner, an icon) is a field with a preview, a button to choose or
  replace it and one to remove it, and its limits said beside it (`project-image-field.tsx`); a
  refused file is said under the field, before anything is sent.
- The environments: Local green, Dev blue, Staging amber, Production pink or purple.
- Code, logs, events and charts are colored. A block of code is highlighted, never plain gray.

## Words

Texts follow the [translation guide](translations.md): never in the code, a whole sentence per key,
English and French together.
