# 0092. The roles of an application leave the sign-in base for the Permissions core

Date: 24 December 2026. Status: accepted, not built. Changes 0069 on one point: where the roles live.

## Context

0069 put the roles of an application in the base: `auth_users.role`, `ROLES` in
`packages/db/src/roles.ts`, `@ForUser({ roles })` and the guard that reads the role at each call.
Every generated project carries them, whether or not it wants permissions.

The owner asked for permissions as official extensions that stay independent but know each other:
a core (**Permissions**: roles, and read / create / modify / delete per table), then **Scope**
(all / group / own), **Profiles** (several per person) and **Named permissions** (`orders.cancel`).
The core must own the roles, so a project that does not install it has none.

These roles are the ones of the generated application. They have nothing to do with the roles of the
tool's own accounts (Admin, Dev, Reader).

## Decision

### Before / after

```mermaid
flowchart LR
  subgraph Before["Before (0069)"]
    C1["Sign-in module"] -->|writes| U1["auth_users: id, email, role, blocked"]
    U1 -->|read at each call| G1["user.guard.ts"]
    R1["ROLES in packages/db/src/roles.ts"] --> G1
  end
  subgraph After["After"]
    C2["Sign-in module (no role)"] -->|writes| U2["auth_users: id, email, blocked"]
    U2 -->|read at each call| G2["user.guard.ts"]
    G2 -->|asks the hook user.roles@1| P["Permissions core (extension)"]
    P --- T["permissions_roles, permissions_user_roles"]
  end
```

- **The base keeps who is signed in** (`auth_users`: id, e-mail, `blocked`). A new project has no
  `role` column and no `ROLES` list.
- **A hook `user.roles@1`** (ADR 0076) lets the guard ask "which role has this person?". Without the
  core, nothing answers and no role exists. With it, the core answers from its own tables.
- **The core owns** `permissions_roles` (Admin and User created by default) and
  `permissions_user_roles` (one row per person: one role per person, as before).
- **`@ForUser({ roles })` stays**, accepted only when the core is installed. The check of the project
  refuses a route that asks for a role in a project without it; it is never accepted in silence.

### Existing projects

1. `auth_users.role` stays in place; nothing is dropped, so the roles of today keep working as they are.
2. Adding the core, on a branch and by hand, copies the roles into `permissions_user_roles`: a migration
   written by hand, with a preview before the merge, and the owner's approval (AGENTS.md).
3. Until then, the tool does not remove what exists. A project never becomes more open than before.
4. Removing the core is refused while tables are protected; its tables stay (`kept/`).

### Safety rules (they hold for the four extensions)

- Removing an extension can only close access, never open it.
- A role right that cannot apply (for example Scope removed) stays defined and closed: profiles do not
  fill the gap.
- A project with policies and no core refuses to start.

## Rejected

- **Roles stay in the base, the core only adds rights.** The project would carry roles it never uses, and
  "no core, no roles" would not hold.
- **Drop `auth_users.role` for existing projects at once.** It would break running applications and
  cannot be undone.

## Consequences

- About 40 files touch roles (element-index, mcp, schemas, console, generator, fixtures): five or six
  tasks. Order: the hook and the guard, the core's tables, the migration, the check of the project and
  the editor and the MCP, then the screens.
- Scope, Profiles and Named permissions require the core and adapt to each other (`integrates`, ADR 0091).
- Nothing is merged into `dev` before `main` goes out (PR 854).
