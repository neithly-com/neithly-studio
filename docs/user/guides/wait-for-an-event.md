# Wait for an event

A workflow can stop until something happens, such as a payment, without using a process.

## 1. Add the wait

In the flowchart, choose **Add a block**, then **Wait for an event**: the card it adds is named **Wait**. In the drawer, choose the event, and set **Time limit**: left empty, the workflow waits without end.

![The menu of nodes on Wait for an event, with the code it writes](../images/en/wait-for-an-event-add.webp)

## 2. Handle the silence

When the time runs out, the wait gives `null`. Add an **If** after it to decide what to do then.

## 3. Try it

In the test mode, start the workflow, then emit the event. The run goes on. To see the time run out, choose **Move time forward** on the run.

A workflow that waits cannot answer a request: start it with an event, or launch it from another workflow.

## Next

- [Events and flow](../events-and-flow.md)
