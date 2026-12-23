# Retry a step that fails

A service you call is sometimes down for a moment. You can ask for the step to be tried again before the run fails.

Take a workflow with a code step that sends an invoice.

## 1. Open the step

In the flowchart, select the step. In the drawer, open **Failures and retries**.

## 2. Choose how often

Set **Attempts** to `3` and **Delay between attempts** to `2s`. The step waits 2 seconds, then 4: the delay doubles each time.

## 3. Choose what happens next

Under **If the step still fails**:

- **Stop the run**: the run fails, unless a **Try** around the step catches the error.
- **Continue with a value**: the workflow goes on with the value you give, such as `null`.

## Do not send twice

A step can run again after it did its work, if the application stops at the wrong moment. Give the service the key of the step, `stepInfo().idempotencyKey`: it stays the same at each attempt, so the service can tell it is the same invoice.

## Next

- [Workflows](../workflows.md)
- [Runs and monitoring](../runs.md)
