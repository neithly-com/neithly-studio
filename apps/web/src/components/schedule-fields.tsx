import { useId } from "react";
import { useTranslation } from "react-i18next";

import { Combobox } from "#src/components/ui/combobox";
import { Field, FieldError, FieldLabel } from "#src/components/ui/field";
import { Input } from "#src/components/ui/input";
import { Select } from "#src/components/ui/select";
import {
  cronOf,
  FREQUENCIES,
  type Frequency,
  MINUTE_STEPS,
  nextStarts,
  type Schedule,
  timeZones,
} from "#src/lib/schedule";
import { cn } from "#src/lib/utils";

/** Monday first, as the week is read here; the numbers are cron's. */
const WEEKDAYS = [1, 2, 3, 4, 5, 6, 0];
const DATES = Array.from({ length: 31 }, (_, at) => at + 1);

/** The name of a weekday of cron: the 4th of January 1970 was a Sunday. */
const weekdayName = (weekday: number, language: string) =>
  new Intl.DateTimeFormat(language, { weekday: "long", timeZone: "UTC" }).format(
    new Date(Date.UTC(1970, 0, 4 + weekday)),
  );

/** The next starts, each in the zone of the schedule; its day said once for those that share it. */
function startsSaid(starts: Date[], timeZone: string, language: string) {
  const day = new Intl.DateTimeFormat(language, {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone,
  });
  const time = new Intl.DateTimeFormat(language, {
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
  });
  return starts
    .map((start, at) => {
      const previous = starts[at - 1];
      return previous && day.format(previous) === day.format(start)
        ? time.format(start)
        : `${day.format(start)} ${time.format(start)}`;
    })
    .join(" · ");
}

/**
 * When a workflow starts (ADR 0077): how often, at what time and in which zone, then what that
 * says, its cron expression and its next starts. Only the next starts for an expression written
 * by hand, and nothing while it cannot be read.
 */
export function ScheduleFields({
  value,
  onChange,
  refused = false,
}: {
  value: Schedule;
  onChange: (value: Schedule) => void;
  /** Creating was asked: a time or an expression that cannot be read is said under its field. */
  refused?: boolean;
}) {
  const { t, i18n } = useTranslation("creating");
  const ids = { frequency: useId(), second: useId(), time: useId(), zone: useId() };
  const { frequency, timezone } = value;
  const set = (given: Partial<Schedule>) => onChange({ ...value, ...given });
  const expression = cronOf(value);
  const starts = nextStarts(expression, timezone);
  const invalid = refused && starts === undefined;
  const four = frequency === "weekly" || frequency === "monthly";
  const three = frequency === "minutes" || frequency === "daily" || frequency === "custom";

  const city = timezone.slice(timezone.lastIndexOf("/") + 1).replaceAll("_", " ");
  const zone = timezone === "UTC" ? t("schedule.utc") : t("schedule.zoneTime", { city });

  return (
    <div className="flex flex-col gap-4">
      <div
        className={cn(
          "grid gap-x-3 gap-y-4",
          three ? "sm:grid-cols-[minmax(0,4fr)_minmax(0,3fr)_minmax(0,3fr)]" : "sm:grid-cols-2",
        )}
      >
        <Field>
          <FieldLabel htmlFor={ids.frequency}>{t("schedule.frequency")}</FieldLabel>
          <Select
            id={ids.frequency}
            value={frequency}
            onChange={(changed) => {
              const next = changed.target.value as Frequency;
              // Written by hand from what was chosen: the expression to change, not an empty field.
              set(next === "custom" ? { frequency: next, expression } : { frequency: next });
            }}
          >
            {FREQUENCIES.map((each) => (
              <option key={each} value={each}>
                {t(`schedule.frequencies.${each}`)}
              </option>
            ))}
          </Select>
        </Field>
        {frequency === "minutes" && (
          <Field>
            <FieldLabel htmlFor={ids.second}>{t("schedule.minutes")}</FieldLabel>
            <Select
              id={ids.second}
              value={String(value.every)}
              onChange={(changed) => set({ every: Number(changed.target.value) })}
            >
              {MINUTE_STEPS.map((each) => (
                <option key={each} value={each}>
                  {each}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {frequency === "weekly" && (
          <Field>
            <FieldLabel htmlFor={ids.second}>{t("schedule.weekday")}</FieldLabel>
            <Select
              id={ids.second}
              value={String(value.weekday)}
              onChange={(changed) => set({ weekday: Number(changed.target.value) })}
            >
              {WEEKDAYS.map((each) => (
                <option key={each} value={each}>
                  {weekdayName(each, i18n.language)}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {frequency === "monthly" && (
          <Field>
            <FieldLabel htmlFor={ids.second}>{t("schedule.date")}</FieldLabel>
            <Select
              id={ids.second}
              value={String(value.day)}
              onChange={(changed) => set({ day: Number(changed.target.value) })}
            >
              {DATES.map((each) => (
                <option key={each} value={each}>
                  {each}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {(frequency === "daily" || four) && (
          <Field>
            <FieldLabel htmlFor={ids.time}>{t("schedule.time")}</FieldLabel>
            <Input
              id={ids.time}
              value={value.time}
              className="font-mono"
              inputMode="numeric"
              autoComplete="off"
              aria-invalid={invalid}
              onChange={(changed) => set({ time: changed.target.value })}
            />
            {invalid && <FieldError>{t("schedule.badTime")}</FieldError>}
          </Field>
        )}
        {frequency === "custom" && (
          <Field>
            <FieldLabel htmlFor={ids.second}>{t("schedule.expression")}</FieldLabel>
            <Input
              id={ids.second}
              value={value.expression}
              className="font-mono"
              autoComplete="off"
              spellCheck={false}
              aria-invalid={invalid}
              onChange={(changed) => set({ expression: changed.target.value })}
            />
            {invalid && <FieldError>{t("schedule.badExpression")}</FieldError>}
          </Field>
        )}
        <Field>
          <FieldLabel htmlFor={ids.zone}>{t("schedule.timezone")}</FieldLabel>
          <Combobox
            id={ids.zone}
            value={timezone}
            options={timeZones().map((each) => ({ value: each }))}
            onValueChange={(chosen) => set({ timezone: chosen })}
          />
        </Field>
      </div>
      {starts && (
        <div role="note" className="flex flex-col gap-1 rounded-lg border bg-muted/40 p-3 text-sm">
          {frequency !== "custom" && (
            <p>
              {frequency === "minutes"
                ? t("schedule.summary.minutes", { count: value.every, zone })
                : t(`schedule.summary.${frequency}`, {
                    time: value.time.padStart(5, "0"),
                    weekday: weekdayName(value.weekday, i18n.language),
                    day: value.day,
                    zone,
                  })}{" "}
              <code className="font-mono text-xs text-muted-foreground">{expression}</code>
            </p>
          )}
          <p className={cn(frequency !== "custom" && "text-xs text-muted-foreground")}>
            {t("schedule.next", { starts: startsSaid(starts, timezone, i18n.language) })}
          </p>
        </div>
      )}
    </div>
  );
}
