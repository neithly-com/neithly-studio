# 0040. Updating the tool itself

Date: 20 December 2026. Status: accepted, built in steps (#663): the published image (#664), the
check of the API (#665, `GET /tool/version`) and the panel of the console (#666: Settings › Version of the tool, and a link in the sidebar). The update button: ADR 0046.

Not to be confused with ADR 0030, which brings the code the tool writes into a **project**. This
record is about the **tool**: the image an instance runs.

## Context

An instance learns of a new version only by reading the repository. Updating it means building the
image on its server, which takes minutes, CPU and memory, from a clone kept for that purpose
(`docs/user/installation.md`). The idea of an update panel in the console, with a branch to follow,
`main` by default, and nothing when the tool is offline, raised the questions answered here.

## Decision

### The image is published

`.github/workflows/image.yml` pushes the image to `ghcr.io/neithly-com/nocode-platform`:

| Tag        | When                                    | Channel   |
| ---------- | --------------------------------------- | --------- |
| `:<tag>`   | each release of `main` (`v2026.12.20`…) | `main`    |
| `:latest`  | the same, last release                  | `main`    |
| `:staging` | each push to `staging`                  | `staging` |
| `:dev`     | a run by hand on `dev` (since 23 Dec.)  | `dev`     |

An update is `docker pull`, then the container made again: no clone and no build on the server. The
image is for `linux/amd64` and `linux/arm64` (changed on 23 December: it was `amd64` only, since an
emulated arm64 build would take several times as long). Each architecture is built on a runner of its
own and pushed by digest, then both are tagged as one. A build that fails on either publishes
neither, so that a tag never holds one architecture only.

### The image knows what it is

The workflow gives the build `TOOL_VERSION` (the tag, or the short commit off `main`), `TOOL_COMMIT`
and `TOOL_CHANNEL`. The image keeps them in its environment and in its OCI labels. An image built by
hand has none: it is "built from source", and the console says to update the source.

### A channel is a branch, and the image says which

The channel an instance follows is the one its image was built for: following `staging` means
running `:staging`, so a choice in the console could not change it without another image.
`UPDATE_CHANNEL` overrides it, for an image built by hand that follows a branch.

- **`main`** compares releases: the latest release of GitHub against `TOOL_VERSION`. What changed is
  the notes of the release.
- **Any other branch** compares commits: the head of the branch against `TOOL_COMMIT`. What changed
  is the number of commits and their subjects.

### Only when online, and never required

The API asks GitHub once at start, then once a day, without a token and without saying anything
about the instance (60 requests an hour are allowed per address; it makes one or two a day).
`UPDATE_CHECK=off` turns the check off, for an instance kept off the internet. When GitHub cannot be
reached, the API says the check could not be made: the console shows nothing, as it would offline.

## Set aside for now

- **The update button.** The container cannot replace itself, and the Docker socket gives the host:
  settled by ADR 0046, with an updater container beside the tool.
- **Choosing the channel in the console**: it is the image's.
- **Building from the source on the server**: what publishing the image avoids.

## Consequences

- The first push makes the package at GitHub private: the owner makes it public once, in the
  settings of the package, and the organisation must allow public packages.
- `release.yml` gives the image job the tag it made.
- The installation guide starts from `docker pull`; building from the source stays, for whoever wants
  it.
