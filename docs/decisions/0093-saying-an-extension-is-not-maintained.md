# 0093. Saying that an extension is not maintained

Date: 24 December 2026. Status: accepted, built (feature #1605). Completes 0051.

## Context

The marketplace could revoke a version, which says "do not use this one". Nothing said that a whole
extension has been given up, so someone could build on it unaware, and nothing separated that
statement from what a machine can only guess (no release for a long time).

## Decision

- **One block, two places.** `maintenance: { status: "unmaintained", message?, replacedBy?, since? }`
  in the `extension.json` of a release (manifest 2), said by the author; the same block in the
  entry of `neithly-studio-registry`, said by its maintainers when the author no longer answers.
  The registry's wins; the index records who said it (`by`). Lifted by removing the block.
- **A hint is not a declaration.** The index adds `signals.stale` (no release for 365 days). The
  tool adds `signals.incompatible` (no version it accepts), as only it knows its own version. Both
  are shown as a dashed neutral chip; neither dims a card, moves it, or shows a notice.
- **Nothing is blocked, nothing is changed.** An unmaintained extension is dimmed and listed last
  in Discover (and can be hidden), carries an amber chip and the replacement, opens its page on a
  notice, and shows the notice where it is added, with the replacement as the main button and
  "Add anyway" kept. A project that uses it is not touched. Amber, apart from the red of a
  revoked version, which stays per version.
- **Read, not stored.** The state comes from the registry each time (15 minutes of cache, the last
  list kept when it is down), and is written nowhere in a project or its lock.
- **A replacement must exist.** An entry naming one the registry does not list is refused; one the
  tool cannot find in the list is left out of the card.

## Rejected

- A state stored in the lock of the project: it would go stale and need a write for a notice.
- The tool deciding by itself that an extension is abandoned: a stable extension would look dead.
- Refusing to add one: the owner of the project decides, with the information.

## Consequences

- Dependencies (0091): the page of an unmaintained extension says which extensions of the project
  need it and that removing it would block them; an extension needing an unmaintained one shows the
  amber mark beside it in the Dependencies tab and in the set an add would write. Nothing blocks
  an add, an update or a removal more than 0091 already does.
- Registry and tool must be updated together to show it; an older tool ignores the fields.

```mermaid
flowchart LR
  A[Author: extension.json] --> I[Index]
  R[Registry entry] -->|wins| I
  I --> T[Tool: marketplace API]
  T -->|incompatible hint| C[Console]
  I -->|stale hint| C
  C --> M[Chip, notice, order, Add anyway]
```
