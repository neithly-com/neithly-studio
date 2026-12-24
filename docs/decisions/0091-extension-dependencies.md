# 0091. Extensions that need, adapt to and refuse each other

Date: 24 December 2026. Status: accepted, being built. It replaces the sentence "No dependencies between
extensions in v1" of ADR 0051 and nothing else in it.

## Context

ADR 0051 gave every extension one manifest and left out dependencies on purpose: two modules met
through a contract of the base, never through each other. The first real case came on the same
day. The permissions of an application are split into a base (Permissions) and extensions that
complete it (Scope, Profiles, Named permissions), and the base needs a user sign-in, whichever
one the project has. Without a way to say it, an extension either carries a copy of what it needs
(two sign-ins in one application) or fails when started.

## Decision

### Four optional blocks in the manifest 2, no new manifest version

```json
"provides":   ["auth.user@1"],
"requires":   [{ "extension": "neithly-com/permissions", "range": "^1.0.0" },
               { "capability": "auth.user@1" }],
"integrates": [{ "extension": "neithly-com/scope", "range": ">=1.2.0" }],
"conflicts":  [{ "extension": "acme-corp/auth", "range": ">=1.0.0",
                 "reason": { "en": "Same users table", "fr": "Même table d'utilisateurs" } }]
```

- **`requires`** is mandatory. It names an extension (owner and name, with a range of versions)
  or a **capability**. `optional` does not exist: a key the tool does not read is refused, not
  dropped.
- **`integrates`** is never mandatory: the extension adapts when the other one is there. Its
  presence never changes the plan that was installed (plans are by combination of settings), never
  stops a removal, and is ignored for cycles. It was proposed by the thread that adds screens to
  extensions and agreed with the one that splits Permissions.
- **`provides`** and **`conflicts`** (an extension, or a capability) say what an extension gives and what it
  cannot live with. A conflict has a reason in both languages, shown to the person.
- **A capability is a named, versioned contract** (`auth.user@1`: a stable `currentUser.id`), a
  closed list that only the tool writes in this version (`capabilities.ts`). A hook point
  (ADR 0076) is a place to plug in; a capability is a service an extension gives to another. Plugging
  into a point that another extension declares is a requirement of that extension.
- **Ranges** are a small part of SemVer (exact, `^`, `~`, comparators), no `||`, no tag, and a
  pre-release only when named exactly.

### One calculation, shown before anything is written

`resolveInstall` (`packages/extensions/src/dependencies.ts`) takes the manifest asked for, the lock of
the branch and a catalog (the registry and the instance) and gives: the extensions to write, in
order; the choices the person has to make; the conflicts; the capabilities already given; what adapts
to what; problems and warnings. The console, the MCP, the merge check and `extension check` use it.

- A requirement already met by the project is kept. Otherwise the newest release that fits
  every range asked, whose `engines` the tool accepts and that is not revoked, is taken. **The tool
  never goes back to an older version of an extension that is installed.**
- A capability with no giver in the project is **chosen by the person** among the extensions that
  give it, those verified first; the tool never chooses (the API takes it as `use`). A giver
  of the project that predates the capability is offered, to be updated.
- Limits: a chain of two requirements, twenty extensions, cycles refused.
- A verified extension needs only verified ones, so that a badge cannot be lent.
- A requirement names an extension of the registry or already installed, never an address.

### Two kinds of incompatibility

- **Seen by the tool**: a route, a table, a variable or a name the project has already. A fact; it is
  never set aside, the cause is changed (the path of a route can be).
- **Said by the author** (`conflicts`): a claim, shown with its reason. A verified author's blocks; one
  nobody verified can be set aside by the person in the console (never by the MCP) when the tool sees
  no cause. A conflict the registry cannot tie to the same owner is reviewed by a human there.

### Writing

- The set is written as **one plan, all or nothing**: each extension over what the one before wrote,
  dependencies first, the registries and the lock once, and the lock as it would be judged as a whole
  (`lockProblems`). The tool **does not commit**: the changes go to the drafts of the branch the
  developer names, who commits them (owner, 24 December).
- **Removal** refuses an extension that another needs, naming it, and offers to remove them together,
  those that need first (`removalSet`). A giver can go when another extension gives the same capability.
  An extension may say what its removal closes or stops, `removal: { title, text }` in its manifest
  (words as for screens: a text, a key of its `locales/` files, or `{ en, fr }`). The tool reads the
  sentences once at install, in each language of the console, into the lock (`sayIn`; the locale
  files are not kept), and the removal preview returns them as `notices` for the amber block of the
  dialog (mockup 9a). The table of closed rights of that mockup is declared as `removal.list` and computed by the tool from a document of the extension (`data/*.json`, read on the branch): a `path` with `*` levels, `when` conditions, and columns that capture a key or a value, an id read as a name in a list of the file, or a constant text. No code of the extension runs; at most 200 rows. A table that needs several files (profiles) is not covered.
  Tables and rows stay, as for any removal. What an extension was brought for is never removed on
  the side: it may hold data.
- **Update** is judged with the lock it would leave: a version that no longer gives what another
  needs, or that is outside a range asked, is refused, unless the extensions that need it move with it.
- **Merge**: two branches each right alone can break together. The lock is judged again on the result, before the merge: the dialog puts the two lock files together as git would (from the last commit in common) and answers what the lock would break (`GET …/branch-merges/extension-check`), before the merge. The merge dialog warns, as for a migration, and says why; the person may merge all the same. Mockup 7 goes further with two buttons that settle it as drafts of the source branch: "keep" puts the removed extension back, "remove also" first brings the target into the source and then writes the removal, so that the target is never broken between the merge and the commit. Bringing the target in is the existing merge with its branches reversed (a real merge commit on the source, as "update dev" does), and the removal is the existing removal route: nothing new is written on the target. If both branches changed the same lines the first step stops, nothing is written, and the conflict screen opens. The check returns, for each broken requirement, what lacks and the extension the source removed that would give it back (`fixes`).

### The lock

Each entry copies `provides`, `requires`, `conflicts` and `integrates` and says why it is there
(`reason`: `chosen` or `dependency`). Checks need neither the network nor a manifest that may be gone.
The file is written at version 3 only when an entry has any of them, as version 2 was for hooks: a
tool from before refuses it rather than dropping what it does not know. A giver installed before
capabilities says nothing of what it gives: it is offered for an update.

## Process

```mermaid
flowchart LR
  A[Manifests: asked, lock, catalog] --> B[Resolve]
  B -->|choice| P[The person chooses a giver]
  P --> B
  B --> C[Check the set: cycle, depth, conflicts, targets, verified]
  C -->|problems| X[Refused, nothing written]
  C --> D[One preview]
  D --> E[Recalculate when applied]
  E -->|different| D
  E --> F[One plan into the drafts of the branch]
```

## Rejected

- **`optional: true` inside `requires`**: two meanings for one word; `integrates` says it.
- **Dependencies with settings** ("Scope wants Permissions with this setting"): plans would multiply.
  A finer capability says it instead.
- **A commit per extension**, and **a branch `ext/<name>` made by the tool**: owner's choice, the
  developer names the branch and commits.
- **Capabilities named by third parties**: one meaning per name for now; a third party that needs
  another extension names it.
- **Forcing the removal of what another needs**: the application would not start.

## Consequences

- `extension.ts` no longer refuses `requires`; it still refuses `dependencies`, with a message that
  points to `requires`.
- A depth limit and a count of twenty are numbers (`MAX_DEPTH`, `MAX_EXTENSIONS`) that can be raised.
- The registry checks the graph of its index (cycle, request not listed, a verified extension that needs
  an unverified one, a conflict toward another owner, a capability given up without a major version).
