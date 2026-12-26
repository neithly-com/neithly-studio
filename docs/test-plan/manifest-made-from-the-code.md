## The manifest made from the code (ADR 0099)

| Cond. | Expected                                                                                                      | Status                                                     |
| ----- | ------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| N     | With no `extension.json`, `build` writes a whole one from `extension.ts` and the files, which the tool reads. | covered: `extensions/manifest.test.ts`, `cli/main.test.ts` |
| N     | What only the manifest says stays, in its order; a permission the code no longer needs goes.                  | covered: `extensions/manifest.test.ts`                     |
| I     | A field of the manifest that `extension.ts` contradicts is named by `check`, with what to run.                | covered: `extensions/manifest.test.ts`                     |
| S     | A column marked `secret` that the manifest leaves out is refused by `check`.                                  | covered: `extensions/manifest.test.ts`                     |
| E     | The version of the tool is raised to what the code needs, never lowered.                                      | covered: `extensions/manifest.test.ts`                     |
| B     | Made twice, the manifest is the same.                                                                         | covered: `extensions/manifest.test.ts`                     |
