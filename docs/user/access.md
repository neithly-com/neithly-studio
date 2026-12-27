# Who may call a route

Each HTTP workflow says who may call it, in **Access**: in the window of a new workflow, then in its **Settings** tab.

| Access                   | Who may call                                               |
| ------------------------ | ---------------------------------------------------------- |
| **Protected by the key** | A program that sends the key of the API, in `x-api-key`    |
| **Signed-in user**       | A person signed in to your application, or some roles only |
| **Public**               | Anyone who knows the address                               |

![The Access setting of a route](images/en/access-setting.webp)

The key is the `API_KEY` of the application: [who sets it](code-reference.md#who-can-call-a-route).

## A signed-in user

The person signs in with a module of the application, such as Basic Auth. Without one, the route refuses everyone: the settings say **No sign-in method**, and **Add** opens the extensions that bring one.

The first route that asks for a signed-in user adds, as drafts, the table `auth_users`, the list of the roles and the guard. Commit them with the workflow: the tool writes the migration.

The values of a node then offer `currentUser.id`, `currentUser.name` and `currentUser.role`. The name and the role can be empty.

- Someone who is not signed in gets a 401.
- A workflow started by an event, or by another workflow, has no signed-in user: give it the id of the person in its input.
- Code that writes in `auth_users` is reported as an error: nobody may give themselves a role.

> If **Access** does not offer a signed-in user, the project is older: [update the code of the tool](branches.md#updating-the-code-of-the-tool) first.

## Roles

**Roles**, beside **Access**, says which roles the route accepts. Type a new one to create it. With **All**, any signed-in person may call; otherwise, someone with another role, or none, gets a 403.

With the Permissions extension installed, the roles are those of its rules file, with a tree: a role gives and takes away only the roles below it, and the one you type is added to the file under Admin. A person has one role at most. A person with no role has the default role of Permissions (User at the start, never Admin) as soon as it is installed, so a route that asks for that role is open to the people who had none: the check of the project says which routes. A person whose role the file no longer has has no role at all, and nothing opens for them. Where the sign-in method lets anyone sign up, **All** is open to any of them: give roles to a route that only your people may call.

## Try it in the test mode

A route that asks for a signed-in user has an **As** field: choose someone who already signed in to this environment, among the latest 100. No password is asked. With **No one**, the route refuses the request.

## Give a role, or block someone

When an extension works on [a table of your project](reference/extensions.md#tables-of-the-project), such as your customers, the people are the rows of that table: a person with no row is refused, **Change access** blocks through the column you matched, and roles come from the extension Permissions. The rest of this section is for `auth_users`.

A person has a row in `auth_users` from their first call. Open it in the [Database](runs.md#the-database) page of the environment:

- in Local and Dev, change the row;
- where the rows are read only, as in a protected environment, an admin of the tool chooses **Change access**, then types the name of the environment. The **Activity** tab of **Administration** keeps who did it.

A role taken away, or a person blocked, counts from their next call.

> Block someone rather than delete their row: a deleted row comes back at their next call, no longer blocked.

### What the extensions know of a person

The row of a person has a third tab beside **Form** and **JSON**: **Extensions**. Each extension that knows something of them has a card there, with a few words such as "Password set" or "Role: Customer", and its actions, such as creating an access link.

An action asks you to confirm first, under what it allows and what stays, as its author wrote them. What it gives to copy is shown once: copy it before you close the row.

| Where you are                               | Who may run an action                                                      |
| ------------------------------------------- | -------------------------------------------------------------------------- |
| Local                                       | You, on your machine. A protected Local runs none                          |
| An environment that is not protected        | Whoever may change the project                                             |
| A protected environment, such as Production | An admin of the tool only, who types its name; the others read whom to ask |

Outside Local, the **Activity** tab of **Administration** keeps who ran it, for whom and when, never what it gave to copy.
