# Commit and merge

Your changes stay drafts until you commit them. Commits and merges are signed with your account.

## Commit your changes

1. Open **Changes**: the drafts are listed by folder, each with its differences. Click a folder to fold or unfold it.
2. Tick what goes into the commit.
3. Say what you changed in a few words (a type such as `feat:` or `fix:` only where the project asks for one), read the warnings, then commit.

> After the commit, the checks run in the background and Dev is deployed again.

If the branch changed under a draft, merge it in the editor first. A new version of a workflow is said in one sentence, then what changes in plain words.

## Warnings before a commit

| The window warns about                               | What to do                  |
| ---------------------------------------------------- | --------------------------- |
| A needed file you did not tick                       | Tick it                     |
| TypeScript errors, with the file and line of each    | Click the file and fix them |
| A [new version](workflows.md#versions) of a workflow | Read why it is needed       |
| Data of Dev lost, changed or refused                 | Check the box to confirm    |

The window checks every ticked file, opened or not, and recalls the warnings of the editor.

## Run the tests

At the top of the editor, **Activity** gathers what runs or has passed on the branch: checks, tests, packages, database migration, deployment of Dev. It counts what is running. Click it, then a line to unfold its details and buttons. What fails or waits for you keeps a badge of its own.

The line of the tests in **Activity** (their badge once they failed) runs the tests of the branch and shows their output under "See the details". They run on what is committed, not on drafts, on an empty database made for the run and removed after it.

When the checks, the tests or a deployment fail, "See the details" opens on the step that failed: the end of its output, where the tool says why it stopped, comes first, and the whole log is one click below. The steps that passed are one line each, their log one click away.

Where the tool has no database to give them, tests that need one say "Tests without database": this does not mean your code is wrong.

## Manage branches

In the branch menu above the files:

- **Create a branch from…**
- **Download the code of…**, as a zip, while the project has no remote.
- **Delete the branch…**, except the default branch or that of an environment. It says first what is lost, then asks for the name.

## Merge branches

1. In the branch menu, choose **Merge into another branch…** and pick the target. The dialog proposes Dev's branch; from that branch, Staging's; otherwise the default branch.
2. The dialog says what it will do (fast-forward, merge commit, nothing) and how many commits it brings.
3. If both branches changed the same files, **Settle the conflicts**: keep one side or write the text. It is saved as one commit.
4. If the last checks of the branch failed, or a migration does not apply, an amber block says so and the button reads **Merge anyway**: it is a warning, the merge stays yours.
5. Merge. For the protected branch of an environment, type the name of the environment. A notice says once the merge is done.

With a remote, the tool fetches first and pushes the result. If a branch moved meanwhile, the merge is refused and you check again.
