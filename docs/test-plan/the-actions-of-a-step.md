## The actions of a step

| Cond. | Expected                                                                                                                              | Status and test                                                                          |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| N     | A step that does several things shows its queries, calls, emissions and returns in order, in the stack, the flowchart and the drawer. | covered: `element-index/actions.test.ts`, `web/pile.test.tsx`, `web/organigram.test.tsx` |
| B     | A step that does one thing has none. Beyond three they are folded.                                                                    | covered: `element-index/actions.test.ts`, `web/pile.test.tsx`, `web/organigram.test.tsx` |
| I     | What the reader does not know is shown as code.                                                                                       | covered: `element-index/actions.test.ts`                                                 |
| N     | What a Return gives back is a block of code in the drawer, one entry of an object or a list per line.                                 | covered: `web/components/code-text.test.ts`, `web/pile.test.tsx`                         |
