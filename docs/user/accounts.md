# Accounts and sign-in

Everyone signs in with their own account. This page creates the first one, invites people and adds other ways to sign in.

## Create the first account

Open the tool: it asks for the first account, which is its admin. Give a name, an email address and a
password of 8 characters at least. From then on, everyone signs in, and **Sign out** is at the bottom
of the sidebar. Then make [your first project](first-project.md).

Until this account exists, anyone who reaches the address of the tool can create it: create it as soon
as the tool is up, and after updating a tool that had no accounts yet.

## Invite people

An admin opens **People** in the sidebar. Each person has a role, which an admin changes there:

- **Admin** does everything, and manages the people. At least one admin always remains.
- **Developer** builds: edits the code, deploys, acts on the runs.
- **Reader** reads everything and changes nothing.

To invite someone, pick a role and choose **Make a link**, then give the link to the person as you
like: no email is sent. The link is shown only once, works once, and ends after 7 days. The person
opens it, gives a name, an email address and a password, and is signed in. **Pending links** lists
the links that wait, and each can be revoked. **Remove** signs a person out at once and closes their
account; what they did in the projects stays.

Other things an admin does to a person, in **People**:

- **Reset the password**: makes a link for someone who forgot theirs. It works once and ends after an
  hour. Choosing **Stop the current password** also signs them out everywhere now, for an account that
  may be in other hands. No email is sent: give the link as you like, it is shown only once.
- **Disable**: the person is signed out at once and cannot sign in again, by password, passkey, GitHub
  or API key, until you **Enable** them. Nothing they made is lost. You cannot disable yourself, nor the
  last admin.
- **Hand the admin role over**: they become an admin and you become a developer, in one move.
- **Activity**: the sign-ins and sensitive changes of every account (password, address, role,
  passkeys, GitHub, devices signed out), kept for 180 days.

A new password must be 8 characters at least, not one that everybody tries first (`password123`,
`12345678`…), and not made of the person's name or email address.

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
