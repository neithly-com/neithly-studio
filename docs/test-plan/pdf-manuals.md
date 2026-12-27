## The PDF manuals

| Cond. | Expected                                                                                                                 | Status and test                                                           |
| ----- | ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------- |
| N     | The pages listed in `manual.json` are read in order, each with its number and title.                                     | covered: `scripts/pdf/manual.test.ts`                                     |
| B     | The page count of a PDF is its page objects; a chapter starts a page, so the contents give its page.                     | covered: `scripts/pdf/manual.test.ts` (count), the build checks the total |
| I     | A page the list leaves out, a missing page, a page without a title, a link to a file or a missing figure fail the build. | covered: `scripts/pdf/manual.test.ts`                                     |
| S     | A figure or an image is read only from `docs/`; a path that leaves it is refused.                                        | covered: `scripts/pdf/manual.test.ts`                                     |
| P     | Chromium missing: the build stops with Playwright's message.                                                             | not tested: nothing to decide, the error is the tool's own                |
| E     | Fonts are those of the console, embedded: the PDF looks the same on a machine without them.                              | not tested: checked by eye on the built PDF at each release               |
