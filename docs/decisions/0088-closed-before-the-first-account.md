# 0088. Before the first account, only the routes that make it answer

Date: 23 December 2026. Status: accepted, built. Changes 0039, 0050 and 0066 on one point.

## Context

0039 left the API open until the first account existed, so that an installation from before the
accounts kept working until it was updated and opened. The tool is not installed anywhere that has no
account, and the case it protected no longer exists. Meanwhile, on a new installation, anyone who
reached the address could make a project (`POST /projects`), list the projects, read the disk
(`/tool/disk`), open the editor's WebSocket or read the documentation of the API, before anyone had
made the account.

## Decision

- **Before the first account, a route answers only if it is marked `@Open()`**: the health, the
  state of the session, the first account, and the routes of sign-in, invitation, reset and
  passkey, which have nothing to give while there is no account. Every other route answers 401
  `sign_in_first`, whatever its method, and so does the WebSocket of the language server.
- **The documentation of the API (`/docs`, `/docs-json`, `/docs-yaml`)** is read with a session at
  any time: Swagger's routes are not Nest's, so a small middleware in front of it asks the session
  too. The console never reads it.
- **A new route is closed unless it says otherwise**, before the first account as after it. A test
  (`accounts/closed-routes.test.ts`) lists every route the API holds, asks each without an account,
  and fails on any that answers and is not in its list of open ones, or that is in it and no longer
  answers: opening a route is a change of that list, read in the review.
- **The first start stays one step**: the console shows the screen of the first account, which
  uses the state of the session and the creation of the account, both open. Projects made before it
  are kept: nothing is deleted or migrated, and they are listed as soon as the account exists.
- **The MCP server and the API keys** need an account to make a key: the first account is made in
  the console, then the key.

## Consequences

- An installation that has projects and no account (one made through the API alone) shows the first
  account screen, then its projects, intact.
- The tests of the API are signed in by `startApp`; the tests that need the real sessions delete
  the accounts to be in the state of a new installation.
