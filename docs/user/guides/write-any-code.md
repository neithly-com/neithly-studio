# Write any code in a workflow

A workflow is a TypeScript class. What the diagram does not offer, you write.

## 1. Open the code

Open the workflow and choose the **Code** view.

## 2. Write a step

Put anything with an effect in a method marked `@Step()`: a library, a loop, a query.

```ts
@Step()
async total(prices: number[]) {
  return prices.reduce((sum, price) => sum + price, 0);
}
```

## 3. Read and write a table

Take the database from the constructor, as `WORKFLOW_DB`: in a step, it writes in the step's transaction. The workflow is listed in the `providers` of its module, as the others are.

```ts
@Workflow({
  slug: "create-order",
  trigger: { type: "http" },
  route: { method: "POST", path: "/orders" },
  input: createOrderInput, // { product_id, quantity }
  oneAtATime: "product_id",
})
export class CreateOrderWorkflow implements WorkflowRun<Input> {
  constructor(@Inject(WORKFLOW_DB) private readonly db: Db) {}

  async run(input: Input) {
    const product = await this.product(input);
    if (product.stock < input.quantity) {
      throw new WorkflowError(409, "Not enough stock");
    }
    return this.save(input);
  }

  @Step()
  async product(input: Input) {
    const [product] = await this.db
      .select()
      .from(productsTable)
      .where(eq(productsTable.id, input.product_id));
    if (!product) throw new WorkflowError(404, "Unknown product");
    return product;
  }

  @Step({ transactional: true })
  async save(input: Input) {
    const [order] = await this.db.insert(ordersTable).values(input).returning();
    return order;
  }
}
```

`productsTable`, `ordersTable` and `Db` come from `@repo/db`, `eq` from `drizzle-orm`, `Workflow` and `WorkflowRun` from `#src/workflows/workflow.decorator`, `WORKFLOW_DB` from `#src/workflows/workflows.module`, `Step` and `WorkflowError` from `@repo/workflow`, `Inject` from `@nestjs/common`. `createOrderInput` is the Zod schema of the input, and `Input` its type.

`oneAtATime` runs the orders of one product one after the other: without it, two runs could read the same stock. It is for one workflow only: see [the settings](../reference/workflows.md).

## 4. Go back to the diagram

The three views show the same file. What the diagram does not recognise stays a **Code** row.

Outside a step, the code runs again when a run resumes: keep the clock, random numbers and calls inside steps.

## Next

- [Code view](../code-view.md)
