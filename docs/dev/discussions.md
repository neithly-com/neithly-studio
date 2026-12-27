# Discussions

GitHub Discussions is where questions and ideas live, so that an answer is found again by search.
Each place has one job:

| Place       | For                                                               |
| ----------- | ----------------------------------------------------------------- |
| Discord     | Talking live. Nothing said there is meant to be found again.      |
| Discussions | Questions and ideas, and what people built.                       |
| Issues      | Bugs, and work that is decided. An idea that is kept becomes one. |

## Categories

| Category      | Format          | Who posts        | What it is for                                       |
| ------------- | --------------- | ---------------- | ---------------------------------------------------- |
| Announcements | Announcement    | Maintainers only | Releases and changes.                                |
| Q&A           | Question/answer | Anyone           | Questions. Mark the right answer.                    |
| Ideas         | Open-ended      | Anyone           | Proposals, with votes (reactions).                   |
| Extensions    | Open-ended      | Anyone           | Help to write an extension, and new ones to present. |
| Show and tell | Open-ended      | Anyone           | What people built with the tool.                     |

There is no "General" (it duplicates Discord) and no "Polls" (it would stay empty).

## Forms

The forms for Q&A and Ideas are in `.github/DISCUSSION_TEMPLATE/`. A form is linked to a category by
its file name, which is the slug of the category: `q-a.yml` for "Q&A", `ideas.yml` for "Ideas". If
a category is renamed, its slug changes and its file must be renamed with it. The forms, like the
templates of the issues, are read from the default branch (`main`): they appear once a release has
reached it.

## Keeping it tidy

- A question that is answered: mark the answer. One that is a bug: convert it to an issue.
- An idea that is kept: open an issue, link it in the discussion, and say so in a comment.
- Never keep a password, a token or an API key that someone pasted: edit it out and tell the person
  to revoke it.
