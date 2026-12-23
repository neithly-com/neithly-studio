## The version of the tool in the console

Settings › Version of the tool, and the sidebar, ADR 0040.

| Cond. | Expected                                                                                                                                       | Status and test                           |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| N     | A newer release is told in the settings, with its notes, a link to it and the commands to pull its image; the sidebar links to it.             | covered: `web/tool-version.test.tsx`      |
| B     | A newer version of a branch lists its latest changes, and how many more there are.                                                             | covered: `web/tool-version.test.tsx`      |
| N     | Up to date: no link in the sidebar.                                                                                                            | covered: `web/tool-version.test.tsx`      |
| P     | GitHub unreachable, check off, or a tool built from its source: the section says nothing is known, with no command and no link in the sidebar. | covered: `web/tool-version.test.tsx`      |
| P     | The version cannot be read: `LoadError` with "Try again", and the rest of the settings stays.                                                  | covered: `web/tool-version.test.tsx`      |
| B     | The notes of a release that fold their lists for GitHub show plain lists, with no HTML tag.                                                    | covered: `api/tool/release-notes.test.ts` |
