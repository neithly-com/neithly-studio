## The stack of a workflow, and its code

| Cond. | Expected                                                                                                                      | Status and test                                                 |
| ----- | ----------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| N     | The same file as a list from the trigger to the end: blocks fold, conditions are in words, and a click opens the same drawer. | covered: `web/pile.test.tsx`, `web/visual-edit/drawer.test.tsx` |
| N     | The value of a simple constant is shown on its name, and a click goes to its declaration.                                     | covered: `web/pile.test.tsx`, `element-index/constants.test.ts` |
| N     | The Code view is code alone: no mark, card or bar on the parts of the workflow.                                               | covered: `web/pile.test.tsx`                                    |
| B     | A value that is not simple shows no constant.                                                                                 | covered: `element-index/constants.test.ts`, `web/pile.test.tsx` |
| E     | The draft of an imported constant, and a folder's `index.ts`, are not read.                                                   | missing: a choice of this first version                         |
