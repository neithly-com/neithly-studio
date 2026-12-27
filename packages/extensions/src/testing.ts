import { expect } from "vitest";

/** How many times larger the second text is. The square of it is far from it, on any machine. */
const LARGER = 8;

/**
 * How many times both texts are read at most. What else runs only ever makes a reading longer, so
 * the shortest of several tells its real time; a reading that follows the square stays over the
 * limit however many times it is done.
 */
const ROUNDS = 10;

/**
 * The milliseconds of processor that this thread spent on `work`, not those that passed: on a busy
 * machine, the wait for a processor would count, and may last for all the rounds.
 */
function timeOf(work: () => void) {
  const before = process.threadCpuUsage();
  work();
  const { user, system } = process.threadCpuUsage(before);
  return (user + system) / 1000;
}

/**
 * Checks that the time of `read` follows the size of what it reads, and not its square: compared
 * with itself on a text 8 times smaller, read 8 times, since a limit in milliseconds tells of the
 * machine. As much is read on both sides, so that a clock with coarse steps (15 ms on Windows) does
 * not count nothing for the small one. Under 100 ms, there is nothing to say.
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
  const limit = () => Math.max(100, before * 4);
  for (let round = 0; round < ROUNDS && (round < 3 || after >= limit()); round += 1) {
    before = Math.min(
      before,
      timeOf(() => {
        for (let part = 0; part < LARGER; part += 1) read(small);
      }),
    );
    after = Math.min(
      after,
      timeOf(() => read(large)),
    );
  }
  expect(after).toBeLessThan(limit());
}
