import { describe, expect, it } from "vitest";

import {
  cronOf,
  scheduleOf,
  defaultSchedule,
  nextStarts,
  type Schedule,
  timeZones,
} from "#src/lib/schedule";

const schedule = (given: Partial<Schedule>): Schedule => ({ ...defaultSchedule(), ...given });

describe("the cron expression of a schedule", () => {
  it.each([
    [{ frequency: "minutes", every: 15 }, "*/15 * * * *"],
    [{ frequency: "minutes", every: 1 }, "* * * * *"],
    [{ frequency: "hourly" }, "0 * * * *"],
    [{ frequency: "daily", time: "06:05" }, "5 6 * * *"],
    [{ frequency: "weekly", time: "23:30", weekday: 0 }, "30 23 * * 0"],
    [{ frequency: "monthly", time: "00:00", day: 31 }, "0 0 31 * *"],
    [{ frequency: "custom", expression: " */15 8-18 * * 1-5 " }, "*/15 8-18 * * 1-5"],
  ] as const)("writes %o as %s", (given, expression) => {
    expect(cronOf(schedule(given))).toBe(expression);
  });

  it.each(["", "6", "24:00", "12:60", "6:00 AM"])("writes nothing for the time %j", (time) => {
    expect(cronOf(schedule({ frequency: "daily", time }))).toBe("");
  });

  it("takes an hour written with one digit", () => {
    expect(cronOf(schedule({ frequency: "daily", time: "6:30" }))).toBe("30 6 * * *");
  });
});

describe("the next starts", () => {
  const from = new Date("2026-12-22T15:00:00Z");

  it("are read in the time zone of the schedule", () => {
    expect(nextStarts("0 6 * * *", "Europe/Paris", from)).toEqual([
      new Date("2026-12-23T05:00:00Z"),
      new Date("2026-12-24T05:00:00Z"),
      new Date("2026-12-25T05:00:00Z"),
    ]);
  });

  it("follow the change to summer time", () => {
    const spring = new Date("2027-03-27T12:00:00Z");
    expect(nextStarts("0 6 * * *", "Europe/Paris", spring, 1)).toEqual([
      new Date("2027-03-28T04:00:00Z"),
    ]);
  });

  it.each(["", "often", "0 6 * *", "0 6 * * * *", "99 6 * * *", "0 0 31 2 *"])(
    "are none for %j",
    (expression) => {
      expect(nextStarts(expression, "UTC", from)).toBeUndefined();
    },
  );

  it("offer UTC first", () => {
    expect(timeZones()[0]).toBe("UTC");
    expect(timeZones()).toContain("Europe/Paris");
  });
});

describe("scheduleOf", () => {
  it.each([
    ["* * * * *", "minutes"],
    ["*/15 * * * *", "minutes"],
    ["0 * * * *", "hourly"],
    ["30 6 * * *", "daily"],
    ["0 6 * * 1", "weekly"],
    ["0 6 15 * *", "monthly"],
    ["*/15 8-18 * * 1-5", "custom"],
    ["*/7 * * * *", "custom"],
    ["0 6 1 1 *", "custom"],
  ])("reads %s as %s, and writes it back as it was", (expression, frequency) => {
    const schedule = scheduleOf(expression, "Europe/Paris");
    expect(schedule).toMatchObject({ frequency, timezone: "Europe/Paris" });
    expect(cronOf(schedule)).toBe(expression);
  });
});
