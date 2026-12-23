# 0084. Variables of Dev, given in its settings

Date: 23 December 2026. Status: accepted, built.

## Context

Dev runs the code of the project, which may read variables of its own (`CARRIER_URL`), and had no
place to give them: the dashboard sent the person to "where this environment is hosted", which for
Dev is the tool. A workflow that read one failed.

## Decision

The settings of Dev list the variables its code expects (ADR 0043) with those given to it. A value is
typed there, sealed, given to the applications at each deploy, and never shown again.

```mermaid
flowchart TB
  subgraph Before
    direction TB
    B1["Settings of Dev: name, branch, protected"] --> B2["API"] -->|"deploy: branch, keys"| B3["Executor"] --> B4["Applications of Dev:<br/>the variables the tool makes only"]
  end
  subgraph After
    direction TB
    A1["Settings of Dev<br/>+ Variables card"] -->|"PUT environment: variables set, remove"| A2[("environment_variables<br/>environment, name, sealed value, date")]
    A2 -->|"deploy: branch, keys, variables"| A3["Executor<br/>keeps them with the keys, root alone reads"]
    A3 --> A4["Applications of Dev:<br/>the given ones, then the tool's, which win"]
    A1 -.->|"GET …/dev/variables: names, set or not, readers, never a value"| A2
  end
```

- The values are sealed as the admin keys are (`KeyVault`, `ENVIRONMENT_KEYS_SECRET`), each for its
  environment and name. One that no longer opens is asked for again.
- The names the tool sets itself (`API_KEY`, `DATABASE_URL`, `ADMIN_API_KEY`, `VALKEY_*`, `NODE_*`,
  `PORT`…) are refused, and the executor lays the tool's values over the given ones in any case.
- Developers and admins give them, as the rest of the settings of Dev (ADR 0039).
- Saving a change deploys Dev again, so that it applies at once.
- The migrations of a deploy and the checks do not get them: they run code with the database only,
  as before, and no variable of the project is needed to apply a schema.

## Rejected

- A `.env` file in the repository: the values would be committed.
- Showing a value again to whoever typed it: nothing on screen needs it, and it would make every
  session a way to read secrets.
- Variables for Staging and Production: the tool does not run them; they stay with the host.
