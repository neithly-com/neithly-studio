import { workflow } from "@neithly-com/sdk";

import { letGo, say } from "./say";
import ticketPrinted from "./ticket-printed.event";
import ticketSold from "./ticket-sold.event";

export default workflow(
  "Print the ticket",
  { on: ticketSold },
  async ({ input, step, sleep, emit }) => {
    await step("Reserve the seat", () => say(`reserved ${input.seat}`));
    await step(
      "Print it on paper",
      async ({ idempotencyKey }) => {
        await say(`printing ${idempotencyKey}`);
        await letGo();
        await say("printed");
      },
      { key: "print" },
    );
    // Said once the print step is recorded: a process killed between the last line of that step and
    // its record would run it again, which the engine allows (at least once) and the check must not
    // mistake for a step done twice.
    await step("Note the wait", () => say("waiting"));
    await sleep("5s");
    await step("Tell the project", async () => {
      await say("told");
      await emit(ticketPrinted, { seat: input.seat });
    });
  },
);
