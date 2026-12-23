import { describe, expect, it } from "vitest";

import { killAllOf, projectUids } from "#src/sweep";

describe("the processes of the projects", () => {
  it("are those of the users of the projects, never of another user of the machine", () => {
    const users = new Map([
      ["root", { uid: 0 }],
      ["neithly-studio", { uid: 990 }],
      ["p_0f8b3c1e2a4d4b6f8c9e1a2b", { uid: 1001 }],
      ["p_short", { uid: 1002 }],
    ]);
    expect([...projectUids(users)]).toEqual([1001]);
  });

  it("are killed again until none is left, and nothing is looked for without a project", async () => {
    let left = 2;
    let rounds = 0;
    const kill = async () => {
      rounds += 1;
      return left--;
    };
    await killAllOf(new Set([1001]), kill);
    expect(rounds).toBe(3);
    await killAllOf(new Set(), kill);
    expect(rounds).toBe(3);
  });
});
