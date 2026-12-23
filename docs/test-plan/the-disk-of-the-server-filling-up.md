## The disk of the server filling up

`GET /tool/disk` and what the console shows of it.

| Cond. | Expected                                                                                                                                                                               | Status and test                                                    |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| N     | Room left: nothing is shown. Almost full: a mark in the top bar, listed with a way to the guide; in the editor, counted with the warnings of the branch. Full: a banner on every page. | covered: `web/disk-alert.test.tsx`, `web/editor-warnings.test.tsx` |
| B     | Under 2 GB free is `low`, under 500 MB `full`.                                                                                                                                         | covered: `api/tool/tool.controller.test.ts`                        |
| P     | A disk that cannot be read warns of nothing.                                                                                                                                           | covered: `api/tool/tool.controller.test.ts`                        |
| E     | The disk read is that of the data volume of the image (`/data`).                                                                                                                       | not covered: needs the image                                       |
