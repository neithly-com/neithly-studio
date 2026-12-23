# Accounts and sign-in

Everyone signs in with their own account. This page creates the first one, invites people and adds other ways to sign in.

## Create the first account

Open the tool: it asks for the first account, which is its admin. Give a name, an email address and a
password of 8 characters at least. From then on, everyone signs in, and **Sign out** is in the menu of
your name, at the bottom of the sidebar. Then make [your first project](first-project.md).

Until this account exists, anyone who reaches the address of the tool can create it: create it as soon
as the tool is up, and after updating a tool that had no accounts yet.

## Invite people

An admin opens **People** in the sidebar. Each person has a role:

- **Admin** sees every project, creates them, and manages the people. At least one admin who can sign in always remains.
- **Developer** edits the code, deploys and acts on the runs of their projects.
- **Reader** reads their projects and changes nothing: the pages show all they hold, marked **Read only** at
  the top, without the buttons that write. The data of a private column is not given to them.

A developer or a reader sees only the projects an admin gives them: the others are nowhere in their
console. Only an admin creates a project, and only an admin imports, updates or uninstalls an extension:
every project of the tool gets it.

Three things are for admins alone: deleting a project; what Production reads (its addresses, its
admin key, which applications are connected, and removing an application it deploys); and the
protection of an environment, taking it away or changing the branch it holds.

To invite someone, choose **Invite someone**, pick a role and tick the projects, then
**Create the link** and give it to the person as you like: no email is sent. The link works once, and
ends after 7 days. The page of the link says who invites and to which projects (their name if there is one, two names and “and 8 other projects” past three). The person gives a name, an email address and a password, and is signed
in, with their projects. **Invitations waiting** lists the links not used yet, with their role, their
projects, who made them and when: copy a link again there, or revoke it: a question comes first, since a revoked link cannot be given back.

The pencil of a person changes their role and their projects.

After an update from a version where everyone saw every project, the developers and the readers see
none until an admin gives them theirs: **People** marks them **No project**. A link made before that
update still works, but can no longer be shown: revoke it and make another if you lost it.

Other things an admin does to someone else, from the **…** of their row in **People**:

- **Reset the password**: makes a link for someone who forgot theirs. It works once and ends after an
  hour. Choosing **Stop the current password** also signs them out everywhere now, for an account that
  may be in other hands. No email is sent: give the link as you like, it is shown only once.
- **Disable the account**: the person is signed out at once and cannot sign in again, by password, passkey, API key
  or GitHub (where the tool offers it), until you **Enable** it. Nothing they made is lost.
- **Hand the admin role over**: they become an admin and you become a developer, in one move. You keep
  every project there is.
- **Remove from the tool**: the person is signed out at once and their account is closed; what they did
  in the projects stays.

**Activity**, at the bottom of the page, lists the sign-ins and sensitive changes of every account (password, address, role,
projects, passkeys, GitHub where offered, devices signed out), kept for 180 days.

A new password must be 8 characters at least, not one that everybody tries first (`password123`,
`12345678`…), and not made of the person's name or email address.

### When the only admin lost their password

No one else can make their link from **People**. Whoever runs the server does it there:

```bash
docker exec neithly-studio node /app/supervisor/src/reset-password.ts you@example.com
```

It prints a link that works once, for an hour. The password stays as it is until the link is used, and
**Activity** notes that a link was made. Without a domain (`SITE_ADDRESS`), put the address you open
the tool at in place of the one between `<` and `>`.

## Sign in with a passkey

In **Account**, **Passkeys** lists the passkeys of your account. Give one a name (the device, say)
and choose **Make a passkey**: the browser asks for your fingerprint, your face, a PIN or your
password manager. On the sign-in screen, **Sign in with a passkey** then signs you in with no password
to type. A passkey works only at the address of the tool where it was made, over HTTPS (or on
localhost): if the tool moves to another name, make your passkeys again, and sign in with your
password meanwhile.

## Sign in with GitHub

Optional. In GitHub, **Settings → Developer settings → OAuth Apps → New OAuth App**: give any name,
your site as the homepage, and, as the authorization callback URL, the address of the tool followed
by `/api/session/github/callback` (for example `https://tool.example.com/api/session/github/callback`).
Copy the client id, make a client secret, and give both to the tool as `GITHUB_CLIENT_ID` and
`GITHUB_CLIENT_SECRET`, then restart it.

The sign-in screen then offers **Sign in with GitHub**. A GitHub account is linked to an account by
its owner, never by guess: signed in, open **Account**, **GitHub**, and choose **Link GitHub**;
or choose **Join with GitHub** on an invitation, which makes the account from your GitHub name and
verified email address, with no password. A GitHub account nobody linked signs in nothing. An account
made with GitHub keeps no password: make a passkey before unlinking GitHub from it.
