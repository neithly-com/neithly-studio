## The home of the editor

| Cond. | Expected                                                                                                               | Status and test                                                    |
| ----- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| N     | The branch, the pending changes, the files opened lately, what can be created, and the state of Dev and of the checks. | covered: `web/editor-home.test.tsx`, `web/new-elements.test.tsx`   |
| B     | With nothing yet, each card says so. The browser keeps the last six files.                                             | covered: `web/editor-home.test.tsx`, `web/lib/preferences.test.ts` |
| P     | What cannot be read is said, never shown as nothing.                                                                   | covered: `web/editor-home.test.tsx`                                |
| E     | A file deleted since leaves the list.                                                                                  | covered: `web/editor-home.test.tsx`                                |
| S     | A protected branch disables what writes.                                                                               | covered: `web/editor-home.test.tsx`                                |
