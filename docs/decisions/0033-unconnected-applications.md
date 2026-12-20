# 0033. Applications not connected to the tool

Date: 20 December 2026. Status: accepted on 20 December 2026; #611 built, #612 not built yet (epic
#610). Completes ADR 0017 and ADR 0022: a connected application keeps what they say.

## Context

Some applications of a project have no reason to be reached by the tool: an internal API such as
"Notifications for the team", deployed on another server, with no public address and no Docker
network shared with the tool. Today every application of an environment is read through its admin
API (ADR 0022, 0024, 0027): such an application would only show errors.

## Decision

- **An application can be marked as not connected.** It is deployed as usual, but the tool sends it
  no request of the admin API, and shows no error for it.
- **It has no console.** It shows only in the navigation bar, with its information: kind, address,
  branch, environment. Losing its pages is accepted: that is the price of not being reachable.
- **Its address** is filled in by the tool when the tool can know it, and the user can change it.
- **No Docker network, no public address** are required: the application may run on any server.
- **Applications call each other over HTTP with a shared secret**, generated per project and
  environment and given to both. It works on one server or across several, whether the called
  application is connected or not. A call without the right secret is refused; the secret is never
  shown in clear once entered, nor logged.
- **A connected application is unchanged**: its console shows what it shows today.

## Rejected

- A Docker network shared by the applications: it binds them to one server.
- A public address for each application: an internal API must not have to be exposed.

## Consequences

- A deployment holds `connected` (true by default): the settings of an environment save it, only
  for an environment whose addresses its developer gives. Dev, deployed by the tool on its own
  server, keeps every application connected.
- The key of the environment is sealed for the addresses of its connected APIs only: one not
  connected takes no key and no connection test.

- The reading of an environment (`@repo/environment-reader`) skips the applications not connected.
- The generator gives each application the secret and a client to call the others (#612).
