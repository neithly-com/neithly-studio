import { GatewayTimeoutException, NotFoundException } from "@nestjs/common";
import { describe, expect, it } from "vitest";

import { SimulationRegistry, simulationResult } from "#src/admin/simulation/simulation";
import {
  SIMULATION_TIMEOUT_MS,
  SimulationController,
  SimulationGuard,
} from "#src/admin/simulation/simulation.controller";
import type { ApiEnv } from "#src/env";

const env = (values: Partial<ApiEnv>) => values as ApiEnv;
const row = {
  table: "orders",
  count: "exact",
  visible: 128,
  total: 412,
  actions: { read: "yes", create: "no", update: "yes", delete: "depends" },
} as const;

describe("the simulation of an extension", () => {
  it("opens in development and where ADMIN_SIMULATION says, never in production alone", () => {
    const open = (values: Partial<ApiEnv>) => () => new SimulationGuard(env(values)).canActivate();
    expect(open({ NODE_ENV: "development" })()).toBe(true);
    expect(open({ NODE_ENV: "production", ADMIN_SIMULATION: "on" })()).toBe(true);
    expect(open({ NODE_ENV: "production" })).toThrow(NotFoundException);
    expect(open({ NODE_ENV: "development", ADMIN_SIMULATION: "off" })).toThrow(NotFoundException);
  });

  it("gives the input to the simulator of the extension and nothing else back than numbers", async () => {
    const registry = new SimulationRegistry();
    let seen: unknown;
    registry.register("neithly-com--permissions", async (input) => {
      seen = input;
      return { rows: [row] };
    });
    const controller = new SimulationController(registry);
    const answer = await controller.adminSimulate(
      { extension: "neithly-com--permissions" },
      { role: "manager", profiles: ["seller"] },
    );
    expect(answer).toEqual({ rows: [row] });
    expect(seen).toEqual({ role: "manager", profiles: ["seller"], person: undefined });
  });

  it("refuses an extension with no simulator, and a second one for the same extension", async () => {
    const registry = new SimulationRegistry();
    const controller = new SimulationController(registry);
    await expect(
      controller.adminSimulate({ extension: "neithly-com--scope" }, { role: "a", profiles: [] }),
    ).rejects.toThrow(NotFoundException);
    registry.register("x", async () => ({ rows: [] }));
    expect(() => registry.register("x", async () => ({ rows: [] }))).toThrow(/already/);
  });

  it("refuses an answer that holds more than numbers: a row, a value, a column", () => {
    expect(
      simulationResult.safeParse({ rows: [{ ...row, sample: [{ email: "a@b.c" }] }] }).success,
    ).toBe(false);
    expect(simulationResult.safeParse({ rows: [{ ...row, count: "many" }] }).success).toBe(false);
    expect(simulationResult.safeParse({ rows: [row], extra: 1 }).success).toBe(false);
  });

  it("gives up on a simulator that takes too long, and stops its counts", async () => {
    const registry = new SimulationRegistry();
    let stopped = false;
    registry.register("slow", (_input, { signal }) => {
      signal.addEventListener("abort", () => (stopped = true));
      return new Promise(() => {});
    });
    const controller = new SimulationController(registry);
    const result = controller.adminSimulate({ extension: "slow" }, { role: "a", profiles: [] });
    const assertion = expect(result).rejects.toThrow(GatewayTimeoutException);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(SIMULATION_TIMEOUT_MS).toBeLessThanOrEqual(10_000);
    // The clock is real here: wait for the limit rather than fake it, which AbortSignal ignores.
    await assertion;
    expect(stopped).toBe(true);
  }, 12_000);
});
