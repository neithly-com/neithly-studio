# 0108. Publishing an extension in one command

Date: 27 December 2026. Status: accepted for now. The owner asked to decide alone during the night and to review on return; the coordinator chose this diagram. Builds on 0107 (check) and the registry of 0051.

## Context

Listing an extension took four manual steps (README of `neithly-studio-registry`): check it, tag a release, make the GitHub release, open a pull request that adds `registry/<owner>/<name>.json`. `extension publish` (#1862) does them, and nothing is published when the check fails.

## Decision

- **The check comes first**: the three levels of 0107. One failure ends the command, nothing written.
- **Then it only reads**: the version and id of `extension.json`, the GitHub repository (`origin`), the folder of the extension in it, a clean git tree, a pushed commit, the tag `v<version>` not on another commit, no release of that version, `gh` signed in. Any of these ends the command before the question.
- **It shows the plan and asks** (`--yes` skips the question, `--dry-run` stops there).
- **It publishes with the author's `git` and `gh`**: tag and push, release, and the first time only a fork of the registry with its entry and a pull request. The tool holds no token. Later versions send nothing to the registry: its index reads the tags every hour.
- **A run that stopped goes on**: the tag already pushed, the fork, the branch, the entry and the pull request are each skipped when they exist, so running the command again never makes a second tag.
- **Not done**: npm (nothing is published on npm), a token typed into the tool (one more secret to keep), a rebuild request to the registry (it needs rights the author does not have).
- **Limit**: the registry reads the tags of the whole repository, so two extensions in one repository share their versions.

## Diagram

```mermaid
flowchart LR
  check["1. extension check, 3 levels"] -->|fails| stop["nothing written"]
  check --> read["2. read: version, repository, clean tree, pushed commit, tag, release, gh"]
  read -->|refused| stop
  read --> plan["3. plan + question (--yes, --dry-run)"]
  plan -->|no| stop
  plan --> do["4. git tag + push, gh release, first time: fork of the registry, entry, pull request"]
```
