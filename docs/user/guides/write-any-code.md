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

## 3. Go back to the diagram

The three views show the same file. What the diagram does not recognise stays a **Code** row.

Outside a step, the code runs again when a run resumes: keep the clock, random numbers and calls inside steps.

## Next

- [Code view](../code-view.md)
