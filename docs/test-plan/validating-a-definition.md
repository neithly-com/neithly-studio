## Validating a definition

`packages/definition` (`docs/nocode/design.md`, section 3).

| Cond. | Expected                                                                                                                                                                                         | Status and test                          |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------- |
| N     | Every operation and the two reference workflows pass. An application serves the modules it lists, the most precise first.                                                                        | covered: `definition/definition.test.ts` |
| B     | The limits of a duration and of `min` and `max`. A reference reaches only what is available at its place, and what the operation returns.                                                        | covered: `definition/definition.test.ts` |
| I     | A malformed document, an unknown name, a duplicate, a misplaced operation (`sleep` in HTTP, `rollback` outside a `catch`) or an ambiguous application is refused, with its place and its reason. | covered: `definition/definition.test.ts` |
