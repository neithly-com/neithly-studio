# Understand a failed run

## 1. Find it

Open **Runs** in the environment, and choose **Failed** in the **Status** filter.

## 2. Read it

Select the failed run, then the expand icon for its whole page: **Error** says why it failed, **Input** what it worked on when the run kept it. **Flowchart** shows where the run stopped.

![A failed run: the error, the steps and the input](../images/en/understand-a-failed-run-page.webp)

## 3. Fix and start again

| Button                           | What it does                                                        |
| -------------------------------- | ------------------------------------------------------------------- |
| **Retry**                        | Goes on from the failed step. The completed steps are not run again |
| **Relaunch with the same input** | A new run: every step runs again, payments included                 |

## Next

- [Runs and monitoring](../runs.md)
