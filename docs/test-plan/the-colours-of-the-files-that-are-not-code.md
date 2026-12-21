## The colours of the files that are not code

| Cond. | Expected                                                                                                                              | Status and test                                                                                                 |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| N     | YAML, Markdown, variables, Dockerfile and SQL are coloured in the editor, the diffs and the previews. A migration says what wrote it. | covered: `web/file-languages.test.tsx`, `web/lib/editor/highlight-code.test.ts`, `web/lib/editor/files.test.ts` |
| E     | The language is known by the name when the extension does not say it. A value goes to the end of its line.                            | covered: `web/lib/editor/files.test.ts`, `web/lib/editor/highlight-code.test.ts`                                |
