# 0082. A draft names who typed it

Date: 23 December 2026. Status: accepted, built. Completes ADR 0034.

## Context

A draft saved elsewhere since could only be taken or written over, and "Keep this text" replaced a
colleague's work at once, without saying whose it was: a draft only kept the id of the tab that typed
it.

## Decision

```mermaid
flowchart TB
  subgraph Before
    T1["drafts: saved_by (tab)"] --> R1["GET draft: savedBy"]
  end
  subgraph After
    T2["drafts: saved_by (tab), saved_by_account<br/>(account, emptied when it is deleted)"] --> R2["GET draft: savedBy, savedByName, savedByMe"]
  end
```

- A typed save records the account. What no one typed (a merge, a move, a new element) records none.
- The same read says whether it is the person asking (`savedByMe`): two accounts may bear one name.
- Only the read of one draft says the name: it is what the console asks before it writes over one.
- Merging two drafts needs no new route: it is the save over a draft saved since (ADR 0034). The
  console says the text to merge from: the one typed here when the other draft has its changes, else
  the committed file, so that a draft once replaced does not lose its lines silently.

## Consequences

An additive migration; drafts saved before it name nobody.
