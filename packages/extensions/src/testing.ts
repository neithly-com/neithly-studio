import { expect } from "vitest";

/** How many times larger the second text is. The square of it is far from it, on any machine. */
const LARGER = 8;

/**
 * How many times both texts are read at most. A pause of the machine only ever makes a reading
 * longer, so the shortest of several tells its real time; a reading that follows the square stays
 * over the limit however many times it is done.
 */
const ROUNDS = 10;

function timeOf(work: () => void) {
  const start = performance.now();
  work();
  return performance.now() - start;
}

/**
 * Checks that the time of `read` follows the size of what it reads, and not its square: compared
 * with itself on a text 8 times smaller, since a limit in milliseconds tells of the machine. Under
 * 100 ms, there is nothing to say.
 *
 * Both are read in turn, three times at least, then until the machine leaves them alone.
 */
export function expectLinear(
  size: number,
  textOf: (size: number) => string,
  read: (text: string) => void,
) {
  const [small, large] = [textOf(size / LARGER), textOf(size)];
  let [before, after] = [Infinity, Infinity];
  const limit = () => Math.max(100, before * LARGER * 4);
  for (let round = 0; round < ROUNDS && (round < 3 || after >= limit()); round += 1) {
    before = Math.min(
      before,
      timeOf(() => read(small)),
    );
    after = Math.min(
      after,
      timeOf(() => read(large)),
    );
  }
  expect(after).toBeLessThan(limit());
}
