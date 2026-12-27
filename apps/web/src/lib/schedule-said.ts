import type { TFunction } from "i18next";

import { type Schedule, scheduleOf } from "#src/lib/schedule";

/** The name of a weekday of cron: the 4th of January 1970 was a Sunday. */
export const weekdayName = (weekday: number, language: string) =>
  new Intl.DateTimeFormat(language, { weekday: "long", timeZone: "UTC" }).format(
    new Date(Date.UTC(1970, 0, 4 + weekday)),
  );

/** A schedule in words, "Every day at 08:00, UTC."; its expression when it was written by hand. */
export function scheduleSaid(schedule: Schedule, t: TFunction<"creating">, language: string) {
  const { frequency, every, timezone, weekday, day, time, expression } = schedule;
  const city = timezone.slice(timezone.lastIndexOf("/") + 1).replaceAll("_", " ");
  const zone = timezone === "UTC" ? t("schedule.utc") : t("schedule.zoneTime", { city });
  if (frequency === "custom") return `${expression}, ${zone}`;
  return frequency === "minutes"
    ? t("schedule.summary.minutes", { count: every, zone })
    : t(`schedule.summary.${frequency}`, {
        time: time.padStart(5, "0"),
        weekday: weekdayName(weekday, language),
        day,
        zone,
      });
}

/** The same for an expression, with the minutes the fields do not offer: every 12 is read too. */
export function cronSaid(
  { cron, timezone }: { cron: string; timezone: string },
  t: TFunction<"creating">,
  language: string,
) {
  const schedule = scheduleOf(cron, timezone);
  const minutes = Number(/^\*\/(\d+) \* \* \* \*$/.exec(cron)?.[1]);
  return scheduleSaid(
    minutes > 0 ? { ...schedule, frequency: "minutes", every: minutes } : schedule,
    t,
    language,
  );
}
