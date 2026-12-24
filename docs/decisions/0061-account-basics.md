# 0061. The basics of an account

Date: 21 December 2026. Status: accepted, built (#1024). Completes 0039; nothing of it is replaced.

## Context

0039 gave the tool accounts, roles, invitations, passkeys and GitHub. What a team expects of any
tool was missing: a way back in when a password is lost, changing one's own password, address and
name, seeing where one is signed in, being able to turn someone off, a trace of what happened, an
image next to a name, and leaving. The tool sends no email yet (a later decision), so none of it may
depend on one.

## Decision

- **Forgotten password: a link made by an admin.** From **People**, an admin makes a link for a
  person; it works once, ends in 60 minutes, and only its SHA-256 is kept (one link per person: a new
  one replaces the old). The person opens it, chooses a password and is signed in; every other
  session of theirs is closed. The same table and page will serve an emailed link later.
  **Forcing** a reset also stops the current password (it becomes "no password", as for a GitHub
  account) and closes all their sessions at once: for an account that may be in other hands.
- **Changing the password, the address or leaving asks the current password again**, counted like a
  failed sign-in (5 in 15 minutes, then 429). An account with no password (made by GitHub) has none to
  give: the session is enough, so that it can set one. Changing the password closes the other
  sessions and keeps this one. The address is compared in lowercase, as at sign-in.
- **Password rules** beyond the 8 characters: not one of a short embedded list of the passwords
  everybody tries first (and not a run of one or two characters, or of consecutive ones), and not
  made of the name or the local part of the address. No rule of composition, as in 0039. Applied where
  a password is chosen (first account, invitation, reset, change); a sign-in applies none, so a
  password made before a rule still opens. A list of leaked passwords checked online was rejected: the
  tool has no outside call, and sends nothing about its people.
- **Open sessions**: a session keeps the browser that opened it (`User-Agent`, cut to 300 characters)
  and its last use (written at most once a minute). **Account** lists them, marks the current one and
  signs one, or all of them, out. A session is identified by the SHA-256 of its token, which is the
  key it already has: it opens nothing, and a session of another account is never found.
- **Disabling** an account (`disabled_at`) signs it out and refuses every way in, password, passkey,
  GitHub and API key, at the place that opens a session and at the place that reads one, so that no
  way in forgets it. It is told (403) only to someone who proved who they are; a wrong password still
  gets the one answer of 0039. Nobody disables themselves, nor the last admin.
- **Handing the admin role over**: the tool has no "owner", only admins. One move makes someone an
  admin and the caller a developer, in a transaction under the lock of the accounts, so that the tool
  always has an admin. Handing over to a disabled account is refused. Making someone admin without
  stepping down is still the role list.
- **Leaving**: the account, its sessions, passkeys, keys and image go (foreign keys); what it made in
  the projects stays. The last admin cannot leave (409): hand the role over first.
- **The last way in stays**: an account with no password and no GitHub keeps its last passkey, and
  one with no password and no passkey keeps GitHub (0039); both answer 409.
- **Nothing that changes how one signs in is for an API key** (`@NoKeys`): password, address, name,
  sessions, passkeys, GitHub, image, leaving. A leaked key must not become the account.
- **Security log** (`security_events`): sign-ins, refused sign-ins of a known address, password
  changes and resets, address and name changes, sessions closed, passkeys and GitHub linked or removed,
  role changes, disabling, handing over, deletion. It holds a code, the address as it was, who did it
  if an admin did, a short detail (the new role, the old address) and the browser: never a secret.
  Each person reads their own; the admins read everyone's. It outlives a deleted account (the account
  id goes null, the address stays) and is pruned after 180 days, at a sign-in. Failed sign-ins of an
  unknown address are not logged: anyone can make them, and they would fill the table.
- **Avatar**: the image the person uploaded, else the one of their linked GitHub account, else their
  initials. An upload is stored in the database (`account_avatars`, bytea), not on a disk: one place
  to back up, nothing more to mount in the image of the tool, and a few tens of kilobytes each. The
  console crops it to a centred square and shrinks it to 256 px as WebP (JPEG where the browser cannot
  write it) before sending; the API takes 256 KB at most, PNG, JPEG or WebP, and checks that the first
  bytes are those of the type it is told (never SVG, which can hold a script). It is served at
  `/api/avatars/<id>?v=<n>` to whoever is signed in, with `nosniff`, and immutable for that address:
  each change counts `v` up. The GitHub one is a redirect to `avatars.githubusercontent.com/u/<number>`,
  by the number kept at the link: no token, no stored image. `accounts.avatar_source` says which shows
  (`upload`, `github`, none); linking GitHub sets it unless there is an upload, unlinking clears it if
  it was GitHub's.

- **The only admin who lost their password** (added on 23 December): no one can make their link from
  People, so the server makes it, `docker exec <tool> node /app/supervisor/src/reset-password.ts
  <email>`. It is the same link, one hour and once, noted in the log with no actor, and the password
  stays until it is used. Whoever runs that command already holds the server, its database and its
  secrets, so it opens nothing they did not have. A disabled account gets none. Rejected: a setting of
  the container that sets a password, which would stay in the Compose file.

## Consequences

- Migration `account_basics`: three tables (`password_resets`, `security_events`, `account_avatars`)
  and five nullable or defaulted columns (`accounts.disabled_at`, `avatar_source`, `avatar_version`,
  `sessions.user_agent`, `last_used_at`). Nothing existing is dropped or rewritten.
- `Account` gains `avatarUrl` and `hasPassword`; `Person` gains `disabled` (not `hasPassword`: an admin
  has no use of it).
- The limit on failed attempts is still in memory (0039): a restart gives a guesser five more tries.
- Not here: emails (verification, reset, alerts), a second factor by code, enterprise SSO, a reset
  link asked by the person themselves.
