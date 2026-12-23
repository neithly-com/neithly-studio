# 0086. The documentation of a generated API is closed in production

Date: 23 December 2026. Status: accepted, built.

## Context

Every generated API served `/docs`, `/docs-json` and `/docs-yaml` to anyone who could reach it. They
list every route of the API, its inputs and its answers: in production, that is a map for whoever
wants to attack it. The tool itself reads `/docs-json`, without a key, to list the routes of an
environment (the Routes tab and the documentation page), including those of a Staging or a
Production it does not host. Closing the path for everyone would have broken both.

## Decision

In production (`NODE_ENV=production`), the three paths, and what the page loads under `/docs/`,
answer the admin key alone, given as `Authorization: Bearer <key>` as the admin API takes it. Any
other call gets the 404 of a path that does not exist, so that nothing says the API has one. The key
is never read from the address.

`API_DOCS=on` opens them to anyone, for a public API; `off` closes them even in development. Unset,
they are open outside production, as the test mode is. Dev of the tool runs in production mode and is
read with its key, as the other environments are.

The tool sends the key it keeps for the environment, in the header, when it reads `/docs-json`; with
none kept it asks without. An API generated before this still answers anyone and ignores the header,
so the tool reads old and new alike.

```mermaid
flowchart TB
  subgraph Before
    direction TB
    B1["Anyone"] -->|"GET /docs-json"| B2["API, any environment"] --> B3["200: every route"]
    B4["Tool"] -->|"GET /docs-json, no key"| B2
  end
  subgraph After
    direction TB
    A1["Anyone, production"] -->|"GET /docs-json"| A2["API"] -->|"no key or a wrong one"| A3["404, as an unknown path"]
    A4["Tool"] -->|"GET /docs-json, Bearer admin key"| A2 -->|"key fits, or API_DOCS=on, or not production"| A5["200"]
  end
```

## Rejected

- Closing it for everyone, with a variable to reopen it: the Routes tab and the documentation page of
  every connected Staging and Production would fall into an error.
- Moving the document under `/admin/v1`: a new route of the admin API, read by a new call of the
  tool, and old APIs would still need the old path. The header on the same path gives the same
  protection with no new contract between the tool and the API.
- A 401 for a missing key: it would tell a stranger the path exists.

## Consequences

- A project generated before this keeps showing its documentation until it is regenerated.
- Whoever reads the documentation of a production API by hand needs the admin key, or `API_DOCS=on`.
