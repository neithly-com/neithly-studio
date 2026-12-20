## Making a folder a module

| Cond. | Expected                                                                                                          | Status and test                                                           |
| ----- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| N     | The module of the folder, and its class in the module above, as drafts; a folder that only drafts make works too. | covered: `element-index/create-module.test.ts`, `web/new-module.test.tsx` |
| I     | `src` itself, a folder outside an application, or a name that is not valid is refused.                            | covered: `element-index/create-module.test.ts`, `web/new-module.test.tsx` |
| E     | A folder that already has its module, or a module above that cannot be written, is said.                          | covered: `web/new-module.test.tsx`, `element-index/create-module.test.ts` |
| S     | Disabled on a protected branch.                                                                                   | covered: `web/explorer-menu.test.tsx`                                     |
