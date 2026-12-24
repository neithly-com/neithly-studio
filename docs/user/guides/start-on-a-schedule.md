# Start a workflow at a set time

Here: a report every morning.

## 1. Choose the schedule

Create a workflow, or open its **Settings** tab, and under **Started by** choose **Schedule**. Choose how often, with its fields (**Custom (cron)** takes a cron expression of five fields), and the time zone (that of your browser by default).

![A new workflow started by a schedule, with its next starts](../images/en/start-on-a-schedule-new-workflow.webp)

## 2. Commit

The schedule runs once the commit is deployed. The workflow takes no input.

To try it without waiting, open the test mode, pick the workflow and choose **Start a run**.

## What to know

- If nothing ran at the set time, one run starts when the application is back, not one per time missed.
- A new run starts even if the one before has not ended.

## Next

- [Workflows](../workflows.md)
