## The manifest made from the code (ADR 0099)

| Cond. | Expected                                                                                                                   | Status                                                     |
| ----- | -------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| N     | With no `extension.json`, `build` writes a whole one from `extension.ts` and the files, which the tool reads.              | covered: `extensions/manifest.test.ts`, `cli/main.test.ts` |
| N     | What only the manifest says stays, in its order; a permission the code no longer needs goes.                               | covered: `extensions/manifest.test.ts`                     |
| I     | A field of the manifest that `extension.ts` contradicts is named by `check`, with what to run.                             | covered: `extensions/manifest.test.ts`                     |
| S     | A column marked `secret` that the manifest leaves out is refused by `check`.                                               | covered: `extensions/manifest.test.ts`                     |
| S     | A secret column is found whatever strings and comments surround it, and one named by hand stays while its table has it.    | covered: `extensions/manifest.test.ts`                     |
| E     | The version of the tool is raised to what the code needs, never lowered.                                                   | covered: `extensions/manifest.test.ts`                     |
| B     | Made twice, the manifest is the same.                                                                                      | covered: `extensions/manifest.test.ts`                     |
| N     | `build` writes the translations of `extension.description` as `descriptions`, and removes it when the translation is gone. | covered: `extensions/type-texts.test.ts`                   |
| I     | `check` refuses a `descriptions` that the `locales/` no longer say, or that the manifest does not say.                     | covered: `extensions/type-texts.test.ts`                   |
| E     | An extension published with no translation passes `check` unchanged.                                                       | covered: `extensions/type-texts.test.ts`                   |

## The texts written in the code (ADR 0099)

| Cond. | Expected                                                                                                                                                                | Status                                                                          |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| N     | The settings, the nodes and the events are shown in the language of the console, from `locales/`.                                                                       | covered: `extensions/manifest.test.ts`, `element-index/extension-texts.test.ts` |
| N     | A text with no translation is shown in English, else as written; who reads the language of the author reads their words.                                                | covered: `words/translate.test.ts`                                              |
| I     | A translation of a text that nothing says any more is refused by `check`.                                                                                               | covered: `extensions/manifest.test.ts`                                          |
| I     | `check` accepts the keys of a type and a column that exist (`types.<type>.label`, `types.<type>.columns.<need>`), and refuses those of a type or a column that is gone. | covered: `extensions/type-texts.test.ts`                                        |
| I     | A file of translations that cannot be read leaves the texts as written.                                                                                                 | covered: `element-index/extension-texts.test.ts`                                |
| E     | An extension in English adds nothing to its package in the project.                                                                                                     | covered: `extensions/short-writing.test.ts`                                     |
