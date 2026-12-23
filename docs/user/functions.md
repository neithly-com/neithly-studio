# Functions

A function is a set of steps that several workflows share. You create it and call it from the editor, not only in code.

## Create a function

In the explorer, open the menu of a folder of an API and choose **New function…**. Give it a name, such as `send-invoice`.

![The menu of the folder orders in the explorer, with New function… outlined](images/en/functions-create.webp)

The tool writes `functions/send-invoice.function.ts`, with a first step named `run`, and lists it in the nearest module. These are drafts until you commit.

```ts
import { Step, WorkflowFunction } from "@repo/workflow";

@WorkflowFunction({ slug: "send-invoice" })
export class SendInvoice {
  @Step()
  async run() {}
}
```

![The file of the function send-invoice: its decorator and its step are outlined](images/en/functions-code.webp)

## Call it from a workflow

In the flowchart, choose **Add a node**. Under **Functions of the project**, each step of each function is listed, such as `send-invoice.run`. Choose one, then give its inputs in the drawer.

**New function…**, in the same menu, creates the function and calls it at once.

![The node picker: under Functions of the project, send-invoice.run is outlined](images/en/functions-call.webp)

## Read and change a function

| View                     | What you can do                                                   |
| ------------------------ | ----------------------------------------------------------------- |
| **Flowchart**, **Stack** | Read each method, chosen by its name above the diagram. Read only |
| **Code**                 | Change the function, add steps and inputs                         |

## What to know

| Topic                  | Rule                                                                                        |
| ---------------------- | ------------------------------------------------------------------------------------------- |
| In the workflow        | A call is one step of the workflow, recorded under `send-invoice.run`                       |
| Retries                | The settings of the step are in the file of the function, not in the drawer of the workflow |
| Where it can be called | A module of the workflow must provide the function                                          |
| Name                   | Two functions cannot have the same name                                                     |
| Form of the workflow   | A function is called from a workflow written as a class, not with `defineWorkflow`          |
