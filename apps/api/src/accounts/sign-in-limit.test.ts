import { describe, expect, it } from "vitest";

import {
  clientOf,
  FAILURE_WINDOW_MS,
  MAX_FAILURES,
  SignInLimit,
} from "#src/accounts/sign-in-limit";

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

describe("clientOf", () => {
  const from = (remoteAddress: string, forwarded?: string) =>
    clientOf({
      headers: forwarded === undefined ? {} : { "x-forwarded-for": forwarded },
      socket: { remoteAddress } as never,
    });

  it("reads what the proxy of this machine added last, and nothing another client says", () => {
    expect(from("127.0.0.1", "10.0.0.1, 192.0.2.7")).toBe("192.0.2.7");
    expect(from("::1")).toBe("::1");
    expect(from("203.0.113.9", "192.0.2.7")).toBe("203.0.113.9");
  });
});
