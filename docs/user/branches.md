# Branches and repository

A project is one git repository. The tool keeps its own copy, with or without a remote.

## With or without a remote

Without a remote, the code lives only in the tool: [back up its volume](updates.md#back-up),
or download the code from **Project settings › Repository** (the branch of Dev, as a zip).

To link a remote, create an empty repository at your host, and a token that can read and push. Give
both in the settings: the address in its field, the token once, in the dialog of **Give the token**.
The address is `https`, without credentials: the token is encrypted and never shown again; the form
says only that it is given. **Replace the token** opens the same dialog.

On GitHub, a fine-grained token needs **Contents** in read and write. A project with a GitHub
Actions file needs **Workflows** too: GitHub refuses a push of that file without it.

A new project has no CI. With a GitHub or GitLab address, the box **Add a CI** adds the file that
host runs at each push to main and each pull or merge request. The GitHub one asks the token for
**Workflows** too; the GitLab one needs a runner that can start Docker.

**Unlink the repository** forgets the address and the token. The tool keeps the code and every
branch, and changes nothing at the host; you can link an empty repository again later.

Once linked, **Connection** says whether the repository answers with the token: connected, the token
refused (replace it), or the repository not answering. It is asked each time the tab opens, and again
with the button beside it. It checks that the token reads the repository; a token that may read but
not push passes it, and the first push says so.

You can also start a project from an existing repository, made by the tool or written by hand with
its [conventions](your-code.md#conventions).

At the top of each page of a project, a badge says whether the execution server answers, and another
whether a remote is linked. A click on the server's badge shows the default branch, the number of
branches, the remote and when it was last read, with a link to the repository settings.

## Branches

| Branch    | Followed by   | Where its changes come from |
| --------- | ------------- | --------------------------- |
| `dev`     | Local and Dev | Your commits                |
| `staging` | Staging       | A merge of `dev`            |
| `main`    | Production    | A merge of `staging`        |

This is the default. The branches are created, downloaded and deleted in the editor, from its branch
menu ([Merge branches](commit.md#merge-branches)), not in the settings. Change the branch of an environment in its settings (**Environment settings**,
in the navigation). The branch of a
**protected** environment is read-only in the editor.

With a remote on GitHub or GitLab, **Project settings › Repository** also says, for each environment
branch, under its own answer, whether the host protects it: the tool asks the API of the host, with the token of the
remote, and never changes a rule there. A branch the tool protects and the host leaves open is
flagged, since the host is where a push is refused. A token that cannot read protections shows
"Host: not read", with the reason; other hosts show nothing.

## Merging branches

A branch is merged into another from the editor: see [Merge branches](commit.md#merge-branches). The tool has no merge requests; for a review, open a pull request at your host (GitHub, GitLab…).

Before it merges, the tool says:

- what the merge does to the rows already there;
- each application it removes from the target (without its `package.json`, the tool no longer builds nor deploys it).

It waits while the tool writes the migration of the last commit. When that migration cannot be written (was a column renamed?), the merge into the branch of a protected environment is refused; into another branch it stays possible, and the question follows the code there.

> A merge deploys nothing by itself: your hosting does, as it follows the branch.

## Updating the code of the tool

A project holds its own copy of the workflow engine and of the admin API. When the tool brings a new version, **Project settings** › **Update** offers it, as a branch to review and merge that keeps what you changed.

The tab compares the branch Dev runs (choose another above). It says when the tool last wrote its code there and whether the branch is up to date. Before making the branch, it lists what the update touches by kind of file (workflow engine, admin API, database migrations, configuration, other), since when the project has not had the tool's code, and what taking each kind or not means. It flags a higher risk when you and the tool changed the same files, or when a database migration comes with it. The risk comes first, in an amber block; each kind of file is a card you open to read what taking the update or not means; the files to settle are cards of their own, each saying whether it is settled.
