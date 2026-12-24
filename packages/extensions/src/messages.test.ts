import { describe, expect, it } from "vitest";

import { type Message, messageText, readMessage } from "./messages";

describe("messages the console says in its own words (#1730)", () => {
  it.each<Message>([
    { code: "neededBy", needers: ["neithly-com--scope"], needed: "neithly-com--permissions" },
    {
      code: "neededBy",
      needers: ["neithly-com--scope", "neithly-com--profiles"],
      needed: "neithly-com--permissions",
    },
    { code: "brokenPlan", extension: "Named permissions" },
    { code: "missingPackage", package: "drizzle-orm" },
    { code: "noDatabase" },
  ])("reads back what it writes: $code", (message) => {
    expect(readMessage(messageText(message))).toEqual(message);
  });

  it("reads nothing in another sentence", () => {
    expect(readMessage("Choose at least one application")).toBeUndefined();
  });
});
