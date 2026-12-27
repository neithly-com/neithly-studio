import { describe, expect, it } from "vitest";

import { appEnv } from "#src/env";

const required = { EXECUTOR_SECRET: "a".repeat(64) };

describe("the commands that check and test a project", () => {
  // `turbo run` defaults to ten tasks at once: the checks of a project of 24 packages reached
  // the 4.5 GiB of the container and one was killed, which showed as a failed commit.
  it("run a few tasks at a time", () => {
    const env = appEnv({ ...process.env, ...required, NODE_ENV: "test" });
    expect(env.CHECK_ARGS).toContain("--concurrency=2");
    expect(env.TEST_ARGS).toContain("--concurrency=2");
  });
});
