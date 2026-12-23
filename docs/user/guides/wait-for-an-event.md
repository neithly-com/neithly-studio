# Wait for an event

A workflow can stop until something happens, such as a payment, without using a process.

## 1. Add the wait

In the flowchart, choose **Add a node**, then **Wait**. In the drawer, choose the event and how long to wait at most.

## 2. Handle the silence

When the time runs out, the wait gives `null`. Add an **If** after it to decide what to do then.

## 3. Try it

In the test mode, start the workflow, then emit the event. The run goes on. You can also move time forward to see the time run out.

A workflow that waits cannot answer a request: start it with an event, or launch it from another workflow.

## Next

- [Events and flow](../events-and-flow.md)
