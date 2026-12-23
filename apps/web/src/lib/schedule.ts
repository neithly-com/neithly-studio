import { CronExpressionParser } from "cron-parser";

/** How often a workflow starts, as the console offers to say it; `custom` is cron written out. */
export const FREQUENCIES = ["minutes", "hourly", "daily", "weekly", "monthly", "custom"] as const;
export type Frequency = (typeof FREQUENCIES)[number];

/** The divisors of an hour: any other number of minutes would leave an uneven gap each hour. */
export const MINUTE_STEPS = [1, 2, 5, 10, 15, 20, 30] as const;

/** A schedule as its fields hold it: each keeps its value while another frequency is shown. */
export interface Schedule {
  frequency: Frequency;
  every: number;
  /** `06:00`, as typed. */
  time: string;
  /** 0 is Sunday, as cron counts. */
  weekday: number;
  /** The date in the month. */
  day: number;
  /** What `custom` holds. */
  expression: string;
  timezone: string;
}

/** Each day at 6, where the reader is. */
export const defaultSchedule = (): Schedule => ({
  frequency: "daily",
  every: 15,
  time: "06:00",
  weekday: 1,
  day: 1,
  expression: "",
  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
});

/** A time of the day, `6:00` or `06:00`. */
const TIME = /^([01]?\d|2[0-3]):([0-5]\d)$/;

/** The cron expression of a schedule; empty while its time cannot be read. */
export function cronOf({ frequency, every, time, weekday, day, expression }: Schedule) {
  if (frequency === "custom") return expression.trim();
  if (frequency === "minutes") return every === 1 ? "* * * * *" : `*/${every} * * * *`;
  if (frequency === "hourly") return "0 * * * *";
  const [, hour, minute] = TIME.exec(time) ?? [];
  if (hour === undefined) return "";
  const at = `${Number(minute)} ${Number(hour)}`;
  if (frequency === "daily") return `${at} * * *`;
  return frequency === "weekly" ? `${at} * * ${weekday}` : `${at} ${day} * *`;
}

/**
 * The fields that write an expression: those of a frequency of the list when they write it back
 * exactly, else `custom` with the expression as it is.
 */
export function scheduleOf(expression: string, timezone: string): Schedule {
  const [minute, hour, day, month, weekday] = expression.trim().split(/\s+/);
  const base: Schedule = { ...defaultSchedule(), expression, timezone };
  const time = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
  const every = minute === "*" ? 1 : Number(minute?.slice(2));
  const candidates: Schedule[] = [
    ...(MINUTE_STEPS.some((step) => step === every)
      ? [{ ...base, frequency: "minutes" as const, every }]
      : []),
    { ...base, frequency: "hourly" },
    { ...base, frequency: "daily", time },
    ...(/^[0-6]$/.test(weekday ?? "")
      ? [{ ...base, frequency: "weekly" as const, time, weekday: Number(weekday) }]
      : []),
    ...(/^([1-9]|[12]\d|3[01])$/.test(day ?? "") && month === "*"
      ? [{ ...base, frequency: "monthly" as const, time, day: Number(day) }]
      : []),
  ];
  return (
    candidates.find((one) => cronOf(one) === expression) ?? {
      ...base,
      frequency: "custom" as const,
    }
  );
}

/**
 * The next times an expression of five fields starts, after `from`; undefined when it cannot be
 * read, or never comes (the 31st of February). Read with the library BullMQ reads it with, so
 * that what is shown is what the app does.
 */
export function nextStarts(expression: string, timezone: string, from = new Date(), count = 3) {
  if (expression.trim().split(/\s+/).length !== 5) return undefined;
  try {
    const interval = CronExpressionParser.parse(expression, { tz: timezone, currentDate: from });
    return Array.from({ length: count }, () => interval.next().toDate());
  } catch {
    return undefined;
  }
}

/** The zones a schedule may be read in, UTC first. */
export const timeZones = () => [
  "UTC",
  ...Intl.supportedValuesOf("timeZone").filter((zone) => zone !== "UTC"),
];
