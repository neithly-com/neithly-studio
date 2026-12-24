# Let users sign in with Basic Auth

For a route that only a signed-in person calls. An admin installs the module once.

## 1. Install the module

Open **Extensions**, then **Discover**, open Basic Auth and choose **Install**.

## 2. Add it to the project

With the project open, open the module, choose **Add to the applications of** the project, then the branch and the applications. Review the new branch and merge it.

![The window that adds Basic Auth to a project](../images/en/extensions-add-module.webp)

## 3. Protect a route

In the **Settings** tab of a workflow, set **Access** to **Signed-in user**, and commit.

The steps then offer `currentUser.id`, `currentUser.name` and `currentUser.role`.

## Next

- [Who may call a route](../access.md)
