## The monitoring of an environment

| Cond. | Expected                                                                                                          | Status and test                                                                                                        |
| ----- | ----------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| N     | Each application with its state and address, the runs under way, the runs per hour and the failures per workflow. | covered: `web/monitoring.test.tsx`                                                                                     |
| B     | A zero leads nowhere; a day without a run says so.                                                                | covered: `web/monitoring.test.tsx`                                                                                     |
| I     | An unknown environment or project is said.                                                                        | covered: `web/monitoring.test.tsx`                                                                                     |
| P     | What cannot be read, or is still being checked, says why, and keeps what it showed.                               | covered: `web/monitoring.test.tsx`                                                                                     |
| E     | The page fits every width, with the keyboard, and passes axe.                                                     | covered: `web/monitoring.test.tsx`, `e2e/tests/layout.spec.ts`, `e2e/tests/a11y.spec.ts`, `e2e/tests/keyboard.spec.ts` |
