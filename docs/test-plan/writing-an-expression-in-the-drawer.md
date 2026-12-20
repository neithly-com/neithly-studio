## Writing an expression in the drawer

| Cond. | Expected                                                                                       | Status and test                                                                              |
| ----- | ---------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| N     | The text is coloured as code, Shift Enter starts a line, and "Open in code" goes to the value. | covered: `web/components/organigram/part-values.test.tsx`, `web/visual-edit/values.test.tsx` |
| B     | The field grows from one to eight lines. "Open in code" needs a value the code has.            | covered: `web/components/organigram/part-values.test.tsx`                                    |
| E     | On a touch screen, the text and its colours take 16 px, so that Safari does not zoom.          | missing: the Chromium of the tests has no touch                                              |
