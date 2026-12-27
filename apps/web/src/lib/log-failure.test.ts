import { afterEach, describe, expect, it, vi } from "vitest";

import { logFailure } from "./log-failure";

describe("logFailure", () => {
  afterEach(() => vi.restoreAllMocks());

  it("logs what failed with the message of the error", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    logFailure("The formatter failed", new Error("connection refused"));
    expect(warn).toHaveBeenCalledWith("The formatter failed: connection refused");
  });

  it("logs a thrown value that is not an error as text", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    logFailure("The search failed", "timed out");
    expect(warn).toHaveBeenCalledWith("The search failed: timed out");
  });

  it("never logs the object itself, which could carry a request body", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    logFailure(
      "The save failed",
      Object.assign(new Error("refused"), { body: { token: "secret" } }),
    );
    expect(JSON.stringify(warn.mock.calls)).not.toContain("secret");
  });
});
