# Decisions

One record per decision: why things are as they are. A decision taken in a conversation, an issue or
a review is not settled until it is written here, in the pull request that applies it, or in a pull
request of its own when nothing is built yet.

## How to keep them up to date

- **A new decision** gets the next number: `NNNN-short-topic.md`, with a date and a status, then the
  context, the decision, what was rejected and the consequences.
- **A major decision** (data model, API contract, structural dependency, infrastructure or
  deployment, hard to undo, or a new system) holds the diagram the owner approved, as a Mermaid
  block: before / after when it changes what exists, process when it creates a system.
- **A decision that changes** revises its record, with a dated section, or gets a new record that
  says which points of the old one it replaces. The old one says, in its status, which record
  changes it. A record is never deleted while what it decided still stands in part.
- **The status** is one of: accepted (built or not, said beside it), set aside, replaced.
- **No names of people**: say what was decided, and when.
- A number missing from the directory was never kept.

## The records

There is no list to keep: each record carries its own number, title and status, so two pull requests
that add records never edit the same line. `pnpm decisions` prints the list (number, title, status);
`pnpm decisions <text>` keeps the records that mention it. Number 0012 was removed with the optional
features of the template (replaced by 0037).

The design of the no-code platform, which these records complete, is in
[`docs/nocode/design.md`](../nocode/design.md).
