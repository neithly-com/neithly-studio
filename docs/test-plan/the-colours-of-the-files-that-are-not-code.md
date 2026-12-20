## The colours of the files that are not code

| Cond. | Expected                                                                                                                              | Status and test                                                                                   |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| N     | YAML, Markdown, variables, Dockerfile and SQL are coloured in the editor, the diffs and the previews. A migration says what wrote it. | covered: `web/file-languages.test.tsx`, `web/lib/highlight-code.test.ts`, `web/lib/files.test.ts` |
| E     | The language is known by the name when the extension does not say it. A value goes to the end of its line.                            | covered: `web/lib/files.test.ts`, `web/lib/highlight-code.test.ts`                                |
