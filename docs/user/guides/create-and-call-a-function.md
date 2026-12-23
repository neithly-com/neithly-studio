# Create a function and call it

A function holds steps that several workflows share. Here: sending an invoice.

## 1. Create it

In the explorer, right-click a folder of the API and choose **New function…**. Name it `send-invoice`.

## 2. Write its step

Open the file in the **Code** view and fill in the `run` method. Its parameters are what a workflow will give it.

## 3. Call it

In the flowchart of a workflow, choose **Add a node**, then `send-invoice.run` under **Functions of the project**. Give its inputs in the drawer.

## Next

- [Functions](../functions.md)
