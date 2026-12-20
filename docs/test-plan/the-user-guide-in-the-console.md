## The user guide in the console

| Cond. | Expected                                                                                                                                                                    | Status and test                                                    |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| N     | The guide opens from the sidebar and from the « ? » of a page, at its section, in the language of the console; its links stay in the console.                               | covered: `web/help.test.tsx`, `web/components/guide/guide.test.ts` |
| B     | A language without a translation shows the English. Each translated page has the sections of the English one, and each link and help button leads to a section that exists. | covered: `web/components/guide/guide.test.ts`                      |
| I     | A page the guide does not have: "Page not found".                                                                                                                           | covered: `web/help.test.tsx`                                       |
| E     | The image builds the console with the guide, and the CI tests the console when only the guide changes.                                                                      | covered: `scripts/ci-changes.test.ts`; by hand: `docker build`     |
