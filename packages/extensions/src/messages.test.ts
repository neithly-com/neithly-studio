import { describe, expect, it } from "vitest";

import { type Message, messageText, readMessage, saidOf } from "./messages";

describe("messages the console says in its own words (#1730)", () => {
  it.each<Message>([
    { code: "neededBy", needers: ["neithly-com--scope"], needed: "neithly-com--permissions" },
    {
      code: "neededBy",
      needers: ["neithly-com--scope", "neithly-com--profiles"],
      needed: "neithly-com--permissions",
    },
    { code: "brokenPlan", extension: "Named permissions" },
    { code: "missingPackage", package: "drizzle-orm", extension: "Basic Auth" },
    { code: "noDatabase" },
  ])("reads back what it writes: $code", (message) => {
    expect(readMessage(messageText(message))).toEqual(message);
  });

  it("gives a code to the sentences it knows, and leaves the others out", () => {
    const text = messageText({ code: "noDatabase" });
    expect(saidOf(["Choose at least one application", text])).toEqual([
      { text, message: { code: "noDatabase" } },
    ]);
  });

  it("reads nothing in another sentence", () => {
    expect(readMessage("Choose at least one application")).toBeUndefined();
  });
});
