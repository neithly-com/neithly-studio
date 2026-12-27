# Accounts and sign-in

Everyone signs in with their own account.

## Create the first account

Open the tool: it asks for the first account, which is its admin. Give a name, an email address and a password. Then make [your first project](first-project.md).

> Until this account exists, the tool answers nothing else, but anyone who reaches its address can create it. Create it as soon as the tool is up.

## Invite people

An admin opens **Administration** in the sidebar; its **People** tab lists them, its **Activity** tab shows the sign-ins and sensitive changes of every account.

| Role          | Sees                        | Can                                                            |
| ------------- | --------------------------- | -------------------------------------------------------------- |
| **Admin**     | Every project               | Create projects and manage people. At least one always remains |
| **Developer** | The projects an admin gives | Edit the code, deploy and act on runs                          |
| **Reader**    | The projects an admin gives | Read only. The data of a private column is not given to them   |

Only an admin can:

- create or delete a project;
- import, update or uninstall an extension (every project of the tool gets it);
- change what Production reads: its addresses, its admin key, its connected applications, and remove an application it deploys;
- take the protection away from an environment, or change the branch it holds.

**Invite someone**: pick a role and tick the projects, then **Create the link**.

![The window that invites someone](images/en/accounts-invite.webp)

| About the link | Rule                                                                                      |
| -------------- | ----------------------------------------------------------------------------------------- |
| Sending it     | You give it to the person: no email is sent                                               |
| Life           | It works once, and ends after 7 days                                                      |
| What it shows  | Who invites, and to which projects (two names and “and 8 other projects” past three)      |
| Waiting links  | **Invitations waiting** lists them: copy one again, or revoke it (a revoked link is lost) |

The pencil of a person changes their role and their projects. The **…** of their row does the rest:

| Action                       | Effect                                                                                                                           |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| **Reset the password**       | Makes a link that works once, for an hour. **Stop the current password** also signs the person out everywhere now                |
| **Disable the account**      | Signs the person out at once; no password, passkey, API key or GitHub sign-in until you **Enable** it. Nothing they made is lost |
| **Hand the admin role over** | They become an admin and you become a developer. You keep every project there is                                                 |
| **Remove from the tool**     | Signs the person out and closes the account. What they did in the projects stays                                                 |

The **Activity** tab lists the sign-ins and sensitive changes of every account, kept for 180 days, one line each. Search it by person, address, event or browser; filter it by event, person, author and period with the chips; click a header (When, Person, Event, Done by) to sort. The search, the filters and the order apply to the whole log, not only to the page shown, and the count says how many lines match. The query stays in the address, so that a link or Back lands on the same view. It also has each action of an extension on a person of an application, except in Local: which one, for whom and where, never the link it gave. It also notes each invitation link made or revoked, each account created with a link, and each API key made or deleted, by name and never by its text: a link or a key opens the tool with no password.

A password has 8 characters at least, is not one that everybody tries first (`password123`, `12345678`…), and is not made of the person's name or email address.

After updating from a version where everyone saw every project, developers and readers see none until an admin gives them theirs: the **People** tab of **Administration** marks them **No project**. A link made before that update still works, but can no longer be shown.

### When the only admin lost their password

Whoever runs the server makes the link there:

```bash
docker exec neithly-studio node /app/supervisor/src/reset-password.ts you@example.com
```

It prints a link that works once, for an hour. The password stays until the link is used, and **Activity** notes that a link was made. Without a domain (`SITE_ADDRESS`), put the address you open the tool at in place of the one between `<` and `>`.

## Sign in with a passkey

Optional, and off by default: the console shows nothing of passkeys until you set `PASSKEYS=on` and restart the tool. Then make one in **Account**, **Passkeys**. Before you update, if people sign in with a passkey, set `PASSKEYS=on`; if an account had only a passkey and you leave it off, make it a link with the command of [When the only admin lost their password](accounts.md#when-the-only-admin-lost-their-password). It works only at the address of the tool where it was made, over HTTPS (or on localhost): if the tool moves to another name, sign in with your password and make your passkeys again.

## Sign in with GitHub

Optional. To turn it on:

1. In GitHub, **Settings → Developer settings → OAuth Apps → New OAuth App**. Give any name, your site as the homepage, and as the authorization callback URL the address of the tool followed by `/api/session/github/callback` (for example `https://tool.example.com/api/session/github/callback`).
2. Give the tool the client id and a client secret, as `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET`, then restart it.

The sign-in screen then offers **Sign in with GitHub**.

| Case                        | What happens                                                                                      |
| --------------------------- | ------------------------------------------------------------------------------------------------- |
| You already have an account | Open **Account**, **GitHub**, and choose **Link GitHub**                                          |
| You have an invitation      | **Join with GitHub** makes the account from your GitHub name and verified email, with no password |
| A GitHub account not linked | It signs nothing in                                                                               |
| Unlinking                   | An account made with GitHub has no password: set a password before unlinking                      |
