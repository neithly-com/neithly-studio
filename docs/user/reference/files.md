# Files

The tool knows what a file holds by the end of its name. It reads your code: nothing else declares it.

| File                             | Holds                                         | Where the tool creates it |
| -------------------------------- | --------------------------------------------- | ------------------------- |
| `<slug>.workflow.ts`             | A workflow                                    | The folder you choose     |
| `<slug>.v<N>.workflow.ts`        | An old version, kept for the runs that use it | Beside the workflow       |
| `<slug>.workflow.test.ts`        | Its tests                                     | Beside the workflow       |
| `<slug>.function.ts`             | A function                                    | `functions/`              |
| `<name>.event.ts`                | An event                                      | `events/`                 |
| `<name>.table.ts`                | A table                                       | `packages/db/src/tables/` |
| `<name>.module.ts`               | A NestJS module                               | The folder of the module  |
| `neithly-studio.extensions.json` | Your changes to the routes of extensions      | The root of the project   |

Do not delete a `.v<N>.workflow.ts` file while runs use it.
