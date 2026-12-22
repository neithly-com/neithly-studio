# Contributing

Thank you for your interest. For anything larger than a small fix, open an issue first, so that we
agree on the idea before you write it. Everyone here follows the
[code of conduct](CODE_OF_CONDUCT.md).

1. Set up the repository with the [developer guide](docs/dev/README.md).
2. Branch from `dev`, and open your pull request to `dev`. `staging` and `main` only receive
   promotions. Each issue has its branch, named by the type of the issue:
   `task/212-python-api`, `feature/198-guest-kinds`, `bug/230-menu-fade`. Write
   `Closes #<number>` in the pull request. Its template lists what the description says.
3. Follow [AGENTS.md](AGENTS.md): it holds the rules of the code, the tests, the commits and the
   pull requests, for people and for coding agents alike.
4. Run `pnpm check` before you ask for a review, and `pnpm turbo run e2e` when you change the API
   contract, the routing or the interface.

## Issues

Issues have a type. An **Epic** is a goal of the [roadmap](https://github.com/orgs/neithly-com/projects),
made of **Features**, its sub-issues. A small Feature is one pull request; a larger one is made of
**Tasks**, one pull request each. A **Bug** stands alone or under any of them. The forms of _New issue_ ask what each one needs.

A Feature too large for one pull request has its Tasks as sub-issues before work starts on it.
While you work, comment on the issue each time you meet a particularity: a choice you made alone, a
trap, a deviation from the plan, a limit. What is left for later, minor
remarks aside, also gets an issue of its own, linked in the pull request. The trail stays in the
issue; non-obvious code is explained in the body of the commit that adds it.

The status of each issue follows its code through the branches, by itself: _In review_ when its pull
request is open, then _On dev_, _On staging_ and _Released_ as its code reaches those branches. An
issue is closed once a pull request merged in `dev` closes it (a pull request that says _Part of_
an issue does not). A Feature or an Epic is _In progress_ as soon as a sub-issue is past _Ready_,
then as far as its lowest sub-issue (_On dev_, _On staging_, _Released_), and is closed with the
last of them. Every push to `dev`, `staging` or `main` reads the whole project again, so a missed
event is made up.

## Decisions, documentation and tests go with the code

A pull request is complete when what it changes is written down in the same pull request:

- **A decision** (a choice of design, of behavior, of a word) has its record in
  [`docs/decisions`](docs/decisions/README.md): a new one, or the record it changes, revised.
- **The guides**: [`docs/user`](docs/user/README.md) for what a user sees,
  [`docs/dev`](docs/dev/README.md) for how the tool is built and worked on.
- **The tests**, and their row in [`docs/test-plan/`](docs/test-plan/README.md).

## Tests

A fix starts with the test that fails without it. Texts of the interface change in English and in
French together; the [translation guide](docs/dev/translations.md) explains how.

## Licence of your work

The tool may not be redistributed, with one exception: you may publish a fork on GitHub to propose
your changes here. [LICENSING.md](LICENSING.md) has the details.

By contributing, you confirm that you have the right to give your work, and you grant NachtTheFerret
a perpetual, worldwide, non-exclusive, free and irrevocable right to use, modify, distribute and
sublicense it, under the licences of [LICENSING.md](LICENSING.md) or any other. You keep your
copyright. What you add to `packages/generator/base` is also under 0BSD for everyone, because it goes
into the projects of the users.
