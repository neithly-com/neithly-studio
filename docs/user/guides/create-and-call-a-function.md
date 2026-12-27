# Create a function and call it

A function holds steps that several workflows share. Here: sending an invoice.

## 1. Create it

In the explorer, right-click a folder of the API and choose **New function…**. Name it `send-invoice`.

## 2. Write its step

The file opens in the view you used last: choose **Code** at the top, and fill in the `run` method. Its parameters are what a workflow will give it.

## 3. Call it

In the flowchart of a workflow, choose **Add a block**, then `send-invoice.run` under **Functions of the project**. The node is named after the method, `run`, with `send-invoice` under it. Give its inputs in the drawer: until then, the node is in error.

## Next

- [Functions](../functions.md)
