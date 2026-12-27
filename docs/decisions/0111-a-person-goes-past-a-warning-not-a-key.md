# 0111. A person goes past a warning, an API key asks one

Date: 27 December 2026. Status: accepted (diagram approved by the owner on 27 December 2026).
Completes 0050 and 0053. Built in parts: the warnings hold a key (#2275), the request a person
answers (#2276), then the console and the MCP server that use it (#2282).

## Context

An assistant works through the MCP server with an API key. Where the console shows a warning to a
person, who may go on, the MCP server read the same warning and took a parameter to go on. The
assistant should settle by itself what it can; what it cannot settle is a person's choice.

## Decision

- **The API reads the warnings itself**, for every request made with an API key, on the very code the
  action is about. Whatever the caller says it checked does not count, and neither does the client it
  uses: a script with a key is held as the MCP server is.
- **What holds a key**:
  - a merge whose migrations may fail on the rows already there or lose data, or whose source has
    checks that did not pass on the commit it takes;
  - a commit of a possible secret, or of drafts whose checks did not pass: those it takes, as they are saved now;
  - a deploy of Dev held because the migration of its branch could not be written.
- **Settling conflicts is not for a key**: it commits texts typed in the request, which no check has
  read. The assistant writes the files as drafts instead.
- **Checks that did not run are not a warning**: the answer is `checks_needed`, with the job when one
  runs already. The MCP server starts them, waits 40 s, and asks again.
- **A warning is refused** with `confirmation_required` and the list of what holds it. The parameters
  of the MCP tools that went past one are gone.
- **A key may ask a person.** The API keeps the request 15 minutes, in memory, and shows it in the
  console to the account of the key. That person, signed in by a session and never by a key, reads
  what would happen and authorises or refuses.
- **An authorisation is for one action, once.** It holds the branches with their commits, the drafts
  as they were, and the warnings that were shown. The API does the action itself; if anything of it
  changed since, nothing is done and the assistant asks again.
- **What the assistant reports** (`reported`: the errors of the editor, which the API does not read)
  holds its action too, and is shown to the person as said by the assistant.
- **A refusal lasts as long as the request would have**: the same action asked again gets the same
  answer, not another request.
- Nothing changes for a person in the console. A protected environment stays out of reach of a key,
  with or without a request.

```mermaid
flowchart TB
  A["A key asks to merge, commit or deploy"] --> W{"The API reads it itself:<br/>a warning?"}
  W -->|no| D["Done, as before"]
  W -->|yes| H["Nothing is done.<br/>The request is kept 15 minutes<br/>and shown in the console"]
  H --> P["The person of the key reads it,<br/>signed in"]
  P -->|Authorise| S{"Still exactly<br/>the same action?"}
  P -->|Refuse| N["Nothing is done,<br/>the assistant is told"]
  H -->|15 minutes| N
  S -->|yes| O["Done by the API, once,<br/>and the assistant gets the result"]
  S -->|no, the code changed| R["Refused:<br/>the assistant asks again"]
```

## Rejected

- A sentence the assistant repeats from the person ("they said yes"): the API cannot tell it from one
  the assistant wrote.
- A code the person gives the assistant: it can be asked for out of context, and says nothing of the
  action it is for.
- A right of the key ("may go past warnings"): given once, it covers every action after it.
- The request in the database: it lives 15 minutes and the API is one process (ADR 0021). A restart
  loses it, and the assistant asks again.
- Letting a commit or a merge through when the checks do not end in 40 s, as the MCP server did: the
  one who asks calls again, the checks go on meanwhile.

## Consequences

- `askConfirmation` goes in the body of the merge, the commit and the deploy. The assistant reads the
  answer at `GET /projects/:id/confirmations/:confirmationId`; authorising, refusing and listing are
  refused to a key.
- Checks a person authorised as failed are not read again: the code is the same, and the executor may
  have forgotten their job.
- A commit made on the branch of Dev in the instant between the last look and the deploy goes with it:
  the executor takes the head of the branch, not a commit it is given.
- An account keeps 20 requests at most, the oldest making room.
- A script that commits or merges with a key runs the checks first
  (`POST /projects/:id/repository/checks`) and waits for them.
- An install that fails (the registry is down) holds a commit too: nothing says what the code is worth.
- The checks take `paths`, the drafts a commit will take. Which drafts each job read is kept in
  memory: after a restart they run again.
- Dev holds a deploy after it answered: a key learns it from the job, and only then may ask to go past.
- The errors of the editor are found by the MCP server, not by the API: they stop its tools, not
  another client.
- A commit made on the branch of Dev is deployed with its migration without a merge: the change of
  its tables is said to the assistant (`migrationWarnings`), and holds nothing.
