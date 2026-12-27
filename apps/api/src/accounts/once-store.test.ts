import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { OnceStore } from "#src/accounts/once-store";
import { PasskeyChallenges } from "#src/accounts/passkey-challenges";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it("gives a value back once, and not past its time", () => {
  const store = new OnceStore<string>(10);
  const first = store.put("a");
  expect(store.take(first)).toBe("a");
  expect(store.take(first)).toBeUndefined();

  const second = store.put("b");
  vi.advanceTimersByTime(10 * 60_000);
  expect(store.take(second)).toBeUndefined();
});

it("holds a set number of values: the oldest makes room", () => {
  const store = new OnceStore<number>(10, 3);
  const names = [1, 2, 3, 4, 5].map((value) => store.put(value));
  expect(store["kept"].size).toBe(3);
  expect(names.map((name) => store.take(name))).toEqual([undefined, undefined, 3, 4, 5]);
});

it("forgets the values past their time at the next one, and keeps the others", () => {
  const store = new OnceStore<string>(10);
  store.put("old");
  store.put("old too");
  vi.advanceTimersByTime(6 * 60_000);
  const recent = store.put("recent");
  vi.advanceTimersByTime(5 * 60_000);
  store.put("new");
  expect(store["kept"].size).toBe(2);
  expect(store.take(recent)).toBe("recent");
});

it("gives a challenge to the account it was kept for only, and once whatever the answer", () => {
  const challenges = new PasskeyChallenges();
  const id = challenges.put("c", "ada");
  expect(challenges.take(id, "bob")).toBeUndefined();
  expect(challenges.take(id, "ada")).toBeUndefined();
  const signIn = challenges.put("d");
  expect(challenges.take(signIn)).toBe("d");
});
