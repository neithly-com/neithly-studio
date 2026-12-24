# Branches and repository

A project is one git repository. The tool keeps its own copy, with or without a remote.

## With or without a remote

Without a remote, the code lives only in the tool: [back up its volume](updates.md#back-up), or download the code from **Project settings › Repository** (the branch of Dev, as a zip).

To link a remote, create an empty repository at your host and a token that can read and push. Give both in the settings. The address is `https`, without credentials. The token is encrypted and never shown again; **Replace the token** gives another.

| What you use          | The token needs                                                  |
| --------------------- | ---------------------------------------------------------------- |
| GitHub, fine-grained  | **Contents** in read and write                                   |
| A GitHub Actions file | **Workflows** too: GitHub refuses a push of that file without it |

A new project has no CI. With a GitHub or GitLab address, **Add a CI** adds the file the host runs at each push to main and each pull or merge request. The GitLab one needs a runner that can start Docker. The GitLab file has not been tried on a real GitLab yet.

| In the settings           | What it does                                                                                                 |
| ------------------------- | ------------------------------------------------------------------------------------------------------------ |
| **Connection**            | Says whether the repository answers with the token. It checks reading only: the first push tells about push  |
| **Unlink the repository** | Forgets the address and the token. The tool keeps the code and every branch, and changes nothing at the host |

You can also start a project from an existing repository, made by the tool or written by hand with its [conventions](your-code.md#conventions).

At the top of each page of a project, badges say whether the execution server answers and whether a remote is linked.

## Branches

| Branch    | Followed by   | Where its changes come from |
| --------- | ------------- | --------------------------- |
| `dev`     | Local and Dev | Your commits                |
| `staging` | Staging       | A merge of `dev`            |
| `main`    | Production    | A merge of `staging`        |

![The branch menu](images/en/branches-menu.webp)

This is the default. The branches are created and deleted in the editor, from its branch menu, not in the settings. Change the branch of an environment in its **Environment settings**. The branch of a **protected** environment is read-only in the editor.

With a remote on GitHub or GitLab, **Project settings › Repository** also says whether the host protects each environment branch. The tool only reads it, with the token of the remote, and never changes a rule there. A branch the tool protects and the host leaves open is flagged, since the host is where a push is refused. A token that cannot read protections shows "Host: not read", with the reason.

## Commits pushed elsewhere

When a remote is linked, the tool checks it (at most once a minute) and shows a badge, "N on remote", to the right of the branch selector when the remote has commits that the branch lacks, for example after a push from your computer. Press it to fetch them. The badge appears only to people who can write, and nothing moves until you press it. When the remote cannot be reached, no badge is shown.

If someone rewrites the history of a branch at the host (a reset followed by a force-push), a fetch makes the tool's branch the same as the remote's. The commits the tool had on that branch and the remote no longer has are not deleted: the tool keeps them, out of the list of branches, so that they can be found again.

Before that, the badge beside the branch selector turns red and says **History rewritten**: it opens the choice to fetch and keep the commits, or to wait. After the fetch, a notice says how many commits were kept, and **Bring back as a branch** makes them a branch named `recovered/<branch>-<sha>`, pushed like any branch. The same badges (**N on remote**, **History rewritten**) appear in the header of the other pages of the project, and **Remote not responding** appears on every page when the remote does not answer: your drafts are kept, and you can commit again once it answers.

## Merging branches

A branch is merged into another from the editor: see [Merge branches](commit.md#merge-branches). The tool has no merge requests; for a review, open a pull request at your host (GitHub, GitLab…).

Before it merges, the tool says:

- what the merge does to the rows already there;
- each application it removes from the target (without its `package.json`, the tool no longer builds nor deploys it).

It waits while the tool writes the migration of the last commit. When that migration cannot be written (was a column renamed?), the merge into the branch of a protected environment is refused; into another branch it stays possible, and the question follows the code there.

> A merge deploys nothing by itself: your hosting does, as it follows the branch.

## Updating the code of the tool

A project holds its own copy of the workflow engine and of the admin API. When the tool brings a new version, **Project settings** › **Update** offers it, as a branch to review and merge that keeps what you changed.

The tab compares the branch Dev runs (choose another above). Before making the branch, it lists what the update touches by kind of file (workflow engine, admin API, database migrations, configuration, other) and what taking each kind or not means. It flags a higher risk, in an amber block, when you and the tool changed the same files, or when a database migration comes with it. The files to settle are cards of their own.
