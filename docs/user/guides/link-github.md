# Link a project to GitHub

The tool keeps the code on its own. A remote repository gives you a copy and pull requests.

## 1. Prepare GitHub

Create an **empty** repository, and a fine-grained token with **Contents** in read and write. Add **Workflows** if you want a CI.

## 2. Link it

In **Project settings › Repository**, give the `https` address of the repository, then **Give the token**. The token is encrypted and never shown again.

To add the CI file of GitHub, tick **Add a CI (GitHub Actions)**.

## 3. Check

**Connection** says whether the repository answers. A token that reads but cannot push passes this check: the first push says so.

GitLab works the same way. Its CI has not been tried on a real GitLab yet.

## Next

- [Branches and repository](../branches.md)
