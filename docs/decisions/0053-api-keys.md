# 0053. API keys for programs and AI assistants

Date: 20 December 2026. Status: accepted on 20 December 2026 (the owner asked for a dedicated key
with a menu in the preferences). Built (#574).

## Context

The MCP server (ADR 0050) signed in with the e-mail and password of an account, or carried the
cookie of a session. An account that signs in by passkey or GitHub has no password, a session
cookie ends and cannot be revoked apart from the browser's, and a password in the settings of an
assistant is the password of a person.

## Decision

- **A table `api_keys`**: the account, a name, the hash of the key, its first characters, whether it
  only reads, its dates (made, last used). It goes with its account (cascade). The migration only
  adds.
- **A key is `nck_` and 32 random bytes** (base64url). Its text is returned once, when it is made;
  the tool keeps its SHA-256, which opens nothing, and the first ten characters to tell keys
  apart. A lost key is revoked and made again.
- **A request carries `Authorization: Bearer <key>`.** The guard reads a key before a cookie. A key
  that opens nothing (wrong, revoked) is a 401, never a quiet fall back to the cookie. The date of
  last use is written at most once a minute.
- **A key has the rights of its account**, or those of a reader when it is made read only. It
  never reaches the people and their invitations (`@AdminOnly`), nor the keys themselves: a
  leaked key must not grow its reach. `GET /session` answers for a key as it does for a cookie, so
  that a tool knows whom it acts as.
- **A menu in the preferences** (API keys) makes (name, read only), lists (prefix, dates) and
  revokes. Every role makes its own keys.
- **`nocode-mcp` reads `NOCODE_API_KEY`**, and no longer an e-mail, a password or a session.

## Rejected

- **A token that is a signed document (JWT).** Revoking it needs a list on the server anyway, and
  a random key with a hash is simpler to reason about.
- **Keeping e-mail and password in the MCP.** Two ways to sign in is one more to secure; the key
  does everything the password did, and can be revoked alone.
- **Scopes per route.** Read only or all is enough for now.
