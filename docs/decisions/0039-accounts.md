# 0039. Accounts, sessions and roles

Date: 20 December 2026. Status: accepted, built in steps (#569: #654 sessions of the API, #655
the console, #656 roles and invitations, #657 passkeys, #658 GitHub). Completed by 0061 (reset links,
sessions, security log, avatar). Changed by 0066: a member reaches the projects they are assigned to,
only an admin makes one, and the link of an invitation can be read again. Changed by 0088: before
the first account, only the routes that make it answer.

## Context

The tool had no accounts: whoever reached its address could do everything, and the host check
(`ALLOWED_HOSTS`) was its only guard. A team shares one tool (ADR 0034), so it needs to know who
is who, and what each may do.

## Decision

- **An account has an email, a name, a password and a role** (`admin`, `developer`, `reader`).
  No outside service: the tool runs on a server of its owner. Passkeys (#657) and GitHub (#658,
  an OAuth app of the owner) are other ways to sign in to the same account.
- **The first account is made at the first opening**, by whoever opens the tool, and is an
  admin. Until then the API asks no session, so that an installation from before the accounts
  keeps working until it is updated and opened. The others come by an invitation link that an
  admin gives (#656), without email.
- **Passwords: scrypt** (Node's crypto, no dependency), N = 2^17, r = 8, p = 1, salted, the cost
  written in the hash so that it can change. 8 characters at least, no rule of composition.
- **Sessions: a random token in an HttpOnly, SameSite=Lax cookie**, Secure behind HTTPS, for 30
  days. The database keeps only its SHA-256: a copy of the table opens nothing. Signing out
  deletes the session on the server.
- **Every route asks a session** (a global guard), but the health and the routes of the session
  (`@Open()`). The WebSocket of the language server asks it too.
- **Roles** (#656), read from the database at each request, so a change applies at once:
  - a **reader** reads: the safe methods (GET, HEAD, OPTIONS), and the POSTs that only read, marked
    `@ForReaders()` (search, format);
  - a **developer** does all but what is marked `@AdminOnly()` (the people and the invitations) and
    the three actions below;
  - an **admin** does all. The tool keeps one admin at least: a demotion or a removal that would
    leave none is refused (409), under a lock.
- **What a developer does not do** (23 December 2026): delete a project; change the admin key, an
  address or a connected application of Production (a removal included, of the application too); take
  the protection of an environment away, or change the branch it protects. They
  cannot be undone or they expose Production, and they are rare, so an admin is not bothered. The API
  refuses them (403 `admin_only`), whatever the screen shows. No new role, and no setting per action.
  Production is the environment whose identifier is `production`.
- **Invitations**: an admin makes a link for a role (`/invitations/<token>` in the console), valid
  7 days, shown once; the table keeps its SHA-256. Opening it, the person gives a name, an
  address and a password: the link is used up in the same transaction as the account is made.
  No email is sent: the admin gives the link as they wish.
- **Passkeys** (#657, `@simplewebauthn/server`): an account makes as many as it wants, each with a
  name; the table keeps the public key, the counter and the transports, never a secret. They
  are discoverable (resident) credentials: signing in asks for no address, the authenticator
  offers its passkeys. No attestation is asked (`none`): the tool does not care which model signs.
  The relying party is where the request came to (its `Host`, which `ALLOWED_HOSTS` vets, and
  `X-Forwarded-Proto`), not a setting, so there is nothing to configure; a request whose `Origin`
  is not that is refused. A challenge is kept in memory for 5 minutes and serves once (one
  process, ADR 0021: a restart only makes the person ask again). An answer whose counter goes
  back is refused as a copied key. A passkey that fails gets the answer of a wrong password.
  Making, listing and removing a passkey is for whoever is signed in, a reader included: it is
  their own. A passkey is bound to the address it was made at: moving the tool to another name
  leaves the passwords as the way in, and each person makes their passkeys again.
- **GitHub** (#658): the owner makes an OAuth App and gives the tool its `GITHUB_CLIENT_ID` and
  `GITHUB_CLIENT_SECRET`; without them the button is not offered. A GitHub account is **linked by
  its owner**, from the preferences (signed in), or when the person accepts an invitation with
  GitHub; it is never linked by a guess from an address, and never makes an account by itself.
  Only a linked GitHub account signs in; its number (not its login, which can be renamed) is what
  is kept. The trip is the authorization-code flow: the state is random, kept in memory for 10
  minutes, serves once, and is also in an HttpOnly cookie of the browser that started it, so that
  a link someone else made signs nobody in. The callback is
  `<address of the tool>/api/session/github/callback`, built from `Host` and
  `X-Forwarded-Proto` as for passkeys. An account made by an invitation takes the primary
  _verified_ address of GitHub (none: refused, the invitation is kept), and has no password
  (`none`, which no password matches): unlinking it needs a passkey first, or it locks out.
- **Failed sign-ins are counted by address**, in memory (revised below: for each client of an
  address). The tool is one process (ADR 0021); a restart gives a guesser more tries, not a way in.
  An unknown address costs the same scrypt as a wrong password, and gets the same answer.

## Consequences

- The tests of the API are signed in by `startApp` with a fake account, as they share one
  database: an account made by one test would close the routes of the others. Only
  `accounts.test.ts` uses the real sessions.
- Until the console has its sign-in screen (#655), an installation that makes an account through
  the API alone locks its console out: the whole of #569 is promoted together.
- The owner of an installation from before the accounts should open it soon after the update:
  until the first account is made, anyone who reaches it can make it.
- **Commits and merges are signed by the account** (R36, lot 14): the console used to ask for a
  name and an e-mail, kept in the browser, until the tool had accounts. The API now signs every
  commit, merge and settled conflict made from the console with the account of the request, and
  ignores any `author` in a body. A request with no account (an installation that has none yet) is
  signed by the tool itself (`PLATFORM_AUTHOR`).

## Revision of 23 December 2026: failed sign-ins are counted for each client

Counted by address alone, five wrong passwords from anyone made the owner of the address wait, an
admin included.

- **A client waits after 5 failures for an address in 15 minutes; every client waits after 50** for
  that address, so that a guesser who changes client is stopped still.
- The client is the address the request comes from. From this machine, that is Caddy (ADR 0021),
  and the client is the one it adds last to `X-Forwarded-For`.
- Behind another proxy or a tunnel in front of the tool, Caddy sees that one only: every visitor is
  then one client, and the limit is that of 5 failures, as before. Naming the proxies Caddy trusts
  would lift it; no setting does yet.

## Revision of 23 December 2026 (2): a browser that signed in before is never held by others

A client that is shared (a tunnel, an office, Caddy seeing one proxy) still let five wrong passwords
from a stranger keep the owner out for 15 minutes, and 50 from many clients kept everyone out.

- **A browser that signed in with the password keeps a cookie that proves it** (`known-device.ts`).
  The proof is a SHA-256 of the account id and the salted scrypt hash of its password: nobody who
  knows an address can make it, no table keeps it, and a new password ends it, as it ends sessions.
  It lasts a year and is renewed at each sign-in.
- **A request with the proof skips the counts of the client and of the address** and has one of
  its own, per account, that only holders of the proof can fill: 5 failures in 15 minutes, then 429. Guessing from such a browser stays as slow as before. A request without it is counted and
  held as before.
- Rejected: an allow-list of addresses (lost behind a proxy, and forgeable where `X-Forwarded-For`
  is not Caddy's) and a delay that grows with failures (it keeps the owner out as well). The price:
  an owner on a browser never used before waits while a guesser is at work; an admin can reset
  the password from another account.
- Through Caddy, `X-Forwarded-For` is replaced by the client's address (`header_up`, checked with
  Caddy 2.10: a forged header does not pass), so only a request that reaches the API directly on
  its port, from this machine, can choose its client; the count of the address, now tighter in
  effect since owners are not in it, still stops it.
