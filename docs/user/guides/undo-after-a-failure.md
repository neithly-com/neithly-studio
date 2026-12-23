# Undo after a failure

A payment went through, then the booking failed: the payment must be refunded.

## 1. Write the two steps

In the **Code** view, give the step the name of the method that undoes it. Here `bank` stands for the client of your payment service:

```ts
@Step({ undo: "refund" })
async charge(amount: number) {
  return bank.charge(amount, stepInfo().idempotencyKey);
}

@Step({ attempts: 5 })
async refund(charge: Charge) {
  return bank.refund(charge.id, stepInfo().idempotencyKey);
}
```

## 2. Let it happen

When a later step fails, the run undoes its completed steps, from the last to the first.

## What to know

- An undo can run more than once: give the service the key of the step.
- Cancelling a run undoes nothing.

## Next

- [Workflows](../workflows.md)
