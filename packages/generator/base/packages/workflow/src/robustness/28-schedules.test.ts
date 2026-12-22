import { describe, expect, it } from "vitest";
import { z } from "zod";

import { createRegistry, defineWorkflow, type WorkflowTrigger } from "../registry";
import { createSchedules, scheduleJobOf } from "../schedules";
import { useHarness, waitUntil } from "../testing/harness";

const harness = useHarness();

/** Each second: BullMQ reads a sixth field, which the tests use to see a start in time. */
const EACH_SECOND = "* * * * * *";
const DAILY = { type: "cron", schedule: "0 6 * * *" } as const;

const nightly = (trigger: WorkflowTrigger, version = 1, slug = "nightly") =>
  defineWorkflow({ slug, version, trigger, input: z.object({}), run: async () => "done" });

/** The schedulers of the engine, as Valkey keeps them. */
async function schedulers() {
  const { queue } = scheduleJobOf().createQueue(harness.redis);
  try {
    const all = await queue.getJobSchedulers();
    return all.map(({ key, pattern, tz }) => ({ key, pattern, tz }));
  } finally {
    await queue.close();
  }
}

const engineOf = (...workflows: ReturnType<typeof nightly>[]) =>
  harness.engine({ workflows, scheduleSyncIntervalMs: 100 });

describe("a workflow that starts on a schedule", () => {
  it("starts when its time comes, and completes", async () => {
    await engineOf(nightly({ type: "cron", schedule: EACH_SECOND }));
    await waitUntil("two runs", async () => (await harness.allRuns()).length >= 2);
    await waitUntil("a completed run", async () =>
      (await harness.allRuns()).some((run) => run.status === "completed"),
    );
    const [first, second] = await harness.allRuns();
    expect(first?.input).toEqual({});
    expect(first?.idempotencyKey).not.toBe(second?.idempotencyKey);
  });

  it("is registered in its time zone, UTC when the code gives none", async () => {
    await engineOf(
      nightly(DAILY),
      nightly({ ...DAILY, timezone: "Europe/Paris" }, 1, "paris-nightly"),
    );
    await waitUntil("both schedulers", async () => (await schedulers()).length === 2);
    expect((await schedulers()).toSorted((a, b) => a.key.localeCompare(b.key))).toEqual([
      { key: "nightly", pattern: DAILY.schedule, tz: "UTC" },
      { key: "paris-nightly", pattern: DAILY.schedule, tz: "Europe/Paris" },
    ]);
  });

  it("follows the code: its schedule changed, then gone", async () => {
    const before = await engineOf(nightly(DAILY));
    await waitUntil("the scheduler", async () => (await schedulers()).length === 1);
    await before.stop();
    const after = await engineOf(nightly({ type: "cron", schedule: "0 7 * * *" }, 2));
    await waitUntil("the new time", async () => (await schedulers())[0]?.pattern === "0 7 * * *");
    await after.stop();
    await engineOf(nightly({ type: "http" }, 3));
    await waitUntil("no scheduler", async () => (await schedulers()).length === 0);
  });

  it("is registered again when Valkey was emptied", async () => {
    await engineOf(nightly(DAILY));
    await waitUntil("the scheduler", async () => (await schedulers()).length === 1);
    await harness.redis.flushdb();
    await waitUntil("the scheduler again", async () => (await schedulers()).length === 1);
  });

  it("keeps the occurrence that waits while no worker ran, when it checks the schedules", async () => {
    // Without a worker: nothing takes the occurrence, as at a restart before the worker is ready.
    const schedules = createSchedules({
      connection: harness.redis,
      scheduled: [{ slug: "nightly", schedule: "*/2 * * * * *", timezone: "UTC" }],
      trigger: async () => {},
      logger: { warn() {} },
      onQueueError: () => {},
      intervalMs: 60_000,
    });
    const { queue } = scheduleJobOf().createQueue(harness.redis);
    const waiting = async () => (await queue.getDelayed()).map((job) => job.id);
    await schedules.sync();
    const due = await waiting();
    await new Promise((resolve) => setTimeout(resolve, 3000));
    await schedules.sync();
    expect(await waiting()).toEqual(due);
    await queue.close();
    await schedules.stop();
  });

  it("makes up for the occurrences missed while no process ran with one run", async () => {
    const workflow = nightly({ type: "cron", schedule: "*/2 * * * * *" });
    const before = await engineOf(workflow);
    await waitUntil("a first run", async () => (await harness.allRuns()).length === 1);
    await before.stop();
    const earlier = new Set((await harness.allRuns()).map((run) => run.id));
    await new Promise((resolve) => setTimeout(resolve, 5000));
    const restarted = Date.now();
    await engineOf(workflow);
    const since = async () => (await harness.allRuns()).filter((run) => !earlier.has(run.id));
    await waitUntil("the run that makes up", async () => (await since()).length > 0);
    await new Promise((resolve) => setTimeout(resolve, 300));
    // The key of a run ends with the time of its occurrence. Two or three passed: one is made up.
    const times = (await since()).map((run) => Number(run.idempotencyKey?.split(":").at(-1)));
    expect(times.filter((time) => time < restarted)).toHaveLength(1);
  });

  it("starts nothing while it is disabled, and takes its times without an error", async () => {
    const warnings: string[] = [];
    const engine = await harness.engine({
      workflows: [nightly({ type: "cron", schedule: EACH_SECOND })],
      logger: { warn: (_context, message) => warnings.push(message) },
    });
    await engine.actions.setEnabled("nightly", false);
    const ran = (await harness.allRuns()).length;
    await new Promise((resolve) => setTimeout(resolve, 2500));
    expect((await harness.allRuns()).length).toBe(ran);
    // A job that threw would be reported here at its first attempt, long before it is failed.
    expect(warnings).not.toContain("A scheduled start failed");
  });

  it("tries a start that fails again for longer than a restart of the database", async () => {
    await engineOf(nightly(DAILY));
    await waitUntil("the scheduler", async () => (await schedulers()).length === 1);
    const { queue } = scheduleJobOf().createQueue(harness.redis);
    const [occurrence] = await queue.getDelayed();
    expect(occurrence?.opts.attempts).toBe(11);
    await queue.close();
  });

  it("gives one run for an occurrence taken twice", async () => {
    const engine = await engineOf(nightly(DAILY));
    const options = { idempotencyKey: "repeat:nightly:1" };
    const first = await engine.trigger("nightly", {}, options);
    expect(await engine.trigger("nightly", {}, options)).toBe(first);
  });

  it("leaves the other schedules when BullMQ cannot read one", async () => {
    await engineOf(
      nightly({ type: "cron", schedule: "not a schedule" }, 1, "broken"),
      nightly(DAILY),
    );
    await waitUntil("the good one", async () => (await schedulers()).length === 1);
    expect((await schedulers())[0]?.key).toBe("nightly");
  });

  it("drops the former time of a schedule changed to one BullMQ cannot read", async () => {
    const before = await engineOf(nightly(DAILY));
    await waitUntil("the scheduler", async () => (await schedulers()).length === 1);
    await before.stop();
    await engineOf(nightly({ type: "cron", schedule: "not a schedule" }, 2));
    await waitUntil("no scheduler", async () => (await schedulers()).length === 0);
  });

  it("starts nothing by itself without a schedule", async () => {
    await engineOf(nightly({ type: "cron" }));
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(await schedulers()).toEqual([]);
  });

  it.each([
    [
      "an unknown time zone",
      { ...DAILY, timezone: "Mars/Olympus" },
      z.object({}),
      "Workflow nightly has an unknown time zone: Mars/Olympus",
    ],
    [
      "an input that wants a field",
      DAILY,
      z.object({ orderId: z.int() }),
      "Workflow nightly starts on a schedule: its input must accept {}",
    ],
  ])("is refused with %s", (_case, trigger, input, message) => {
    const workflow = defineWorkflow({ slug: "nightly", trigger, input, run: async () => null });
    expect(() => createRegistry([workflow], [])).toThrow(message);
  });
});
