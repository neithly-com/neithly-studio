import { describe, expect, it } from "vitest";

import { EnvironmentHealthService } from "#src/projects/environments/environment-health";
import { KeyUnreadable } from "#src/projects/repository/key-vault";

const params = { projectId: "p", environmentId: "e" } as never;

function service(deployed: () => Promise<never>) {
  return new EnvironmentHealthService({ deployed } as never, { reader: {} } as never);
}

describe("health of an environment whose keys cannot be opened", () => {
  it("answers 503 with a code the console translates, not a 500", async () => {
    const health = service(() => Promise.reject(new KeyUnreadable("does not open")));
    await expect(health.health(params)).rejects.toMatchObject({
      status: 503,
      response: { problem: "environment_keys_unreadable" },
    });
  });

  it("leaves another failure as it is", async () => {
    const health = service(() => Promise.reject(new Error("database down")));
    await expect(health.health(params)).rejects.toThrow("database down");
  });
});
