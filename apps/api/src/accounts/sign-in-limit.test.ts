import { describe, expect, it } from "vitest";

import { FAILURE_WINDOW_MS, MAX_FAILURES, SignInLimit } from "#src/accounts/sign-in-limit";

describe("SignInLimit", () => {
  it(`lets an address try ${MAX_FAILURES} times, then makes it wait the end of the window`, () => {
    let now = 1_000_000;
    const limit = new SignInLimit(() => now);
    for (let i = 0; i < MAX_FAILURES; i++) {
      expect(limit.waitFor("a@b.c")).toBe(0);
      limit.failed("a@b.c");
      now += 1000;
    }
    expect(limit.waitFor("a@b.c")).toBe(FAILURE_WINDOW_MS - MAX_FAILURES * 1000);
    expect(limit.waitFor("other@b.c")).toBe(0);
    now += FAILURE_WINDOW_MS;
    expect(limit.waitFor("a@b.c")).toBe(0);
  });

  it("forgets the failures of an address that signs in", () => {
    const limit = new SignInLimit(() => 0);
    for (let i = 0; i < MAX_FAILURES - 1; i++) limit.failed("a@b.c");
    limit.succeeded("a@b.c");
    limit.failed("a@b.c");
    expect(limit.waitFor("a@b.c")).toBe(0);
  });
});
