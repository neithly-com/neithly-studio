# Retry a step that fails

A service you call is sometimes down for a moment. You can ask for the step to be tried again before the run fails.

Take a workflow that calls a stock service to reserve the items of an order.

![Animation: select the HTTP call, open Failures and retries, choose 3 attempts, set the delay to 2 seconds, then choose what happens if it still fails](../images/en/retry-a-step.gif)

## 1. Open the step

In the flowchart, select the call. In the drawer, open **Failures and retries**.

## 2. Choose how often

Set **Retry** to **3 attempts** and **Delay between attempts** to `2` seconds. The step waits 2 seconds, then 4: the delay doubles each time.

## 3. Choose what happens next

Under **If the step still fails**:

- **Stop the run**: the run fails, unless a **Try** around the step catches the error.
- **Continue with a value**: the workflow goes on with the value you give, such as `null`.

## Do not do it twice

A step can run again after it did its work, if the application stops at the wrong moment. Give the service the key of the step, `stepInfo().idempotencyKey`: it stays the same at each attempt, so the service can tell it is the same reservation.

## Next

- [Workflows](../workflows.md)
- [Runs and monitoring](../runs.md)
