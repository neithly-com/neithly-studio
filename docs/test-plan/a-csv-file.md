## A CSV file

| Cond. | Expected                                                                        | Status and test                                                                              |
| ----- | ------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| N     | Opens as a table, with its source a click away, where it is written as a draft. | covered: `web/csv-file.test.tsx`, `web/lib/data/csv.test.ts`, `web/lib/editor/files.test.ts` |
| B     | Empty, it says so; long, it shows its first 1,000 lines.                        | covered: `web/csv-file.test.tsx`                                                             |
| E     | The separator is the one the first line has most.                               | covered: `web/csv-file.test.tsx`, `web/lib/data/csv.test.ts`                                 |
