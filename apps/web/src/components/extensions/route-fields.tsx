import { useId } from "react";
import { useTranslation } from "react-i18next";

import type { ProjectExtensionsExtensionsItem } from "#src/api/generated/api.schemas";
import { Input } from "#src/components/ui/input";
import { Select } from "#src/components/ui/select";

type Override = ProjectExtensionsExtensionsItem["overrides"][string];
/** A route as the form holds it: texts, empty for "as the module says". */
export type Row = {
  path: string;
  access: string;
  requests: string;
  seconds: string;
  /**
   * The project took the limit of its author away, which no field says: kept until something is
   * typed. Emptied after that, the fields mean the limit of the author, as any other.
   */
  unlimited: boolean;
};

export const rowOf = (override: Override | undefined): Row => ({
  path: override?.path ?? "",
  access:
    override?.access === undefined
      ? ""
      : typeof override.access === "string"
        ? override.access
        : `role:${override.access.role}`,
  requests: override?.rateLimit ? String(override.rateLimit.requests) : "",
  seconds: override?.rateLimit ? String(override.rateLimit.seconds) : "",
  unlimited: override?.rateLimit === null,
});

const ACCESSES = ["public", "key", "user", "closed"] as const;

export function overrideOf(row: Row): Override {
  const override: Override = {};
  if (row.path.trim() !== "") override.path = row.path.trim();
  const access = ACCESSES.find((each) => each === row.access);
  if (row.access.startsWith("role:")) override.access = { role: row.access.slice(5) };
  else if (access !== undefined) override.access = access;
  if (row.requests !== "" && row.seconds !== "") {
    override.rateLimit = { requests: Number(row.requests), seconds: Number(row.seconds) };
  } else if (row.unlimited) override.rateLimit = null;
  return override;
}

/** The row once the person types in its limit: digits only, and a limit from then on. */
export function withLimit(row: Row, typed: Partial<Pick<Row, "requests" | "seconds">>): Row {
  const requests = (typed.requests ?? row.requests).replace(/\D/g, "");
  const seconds = (typed.seconds ?? row.seconds).replace(/\D/g, "");
  const isTyped = requests !== "" || seconds !== "";
  return { ...row, requests, seconds, unlimited: row.unlimited && !isTyped };
}

/** What the project changes on a route: its path, who may call it, its rate limit. */
export function RouteFields({
  route,
  row,
  disabled,
  onChange,
}: {
  route: { method: string; path: string };
  row: Row;
  disabled: boolean;
  onChange: (row: Row) => void;
}) {
  const { t } = useTranslation("extensions");
  const id = useId();
  const key = `${route.method} ${route.path}`;
  return (
    <div className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 border-t pt-3 pb-1 text-sm">
      <label htmlFor={`${id}-path`}>{t("routes.path")}</label>
      <Input
        id={`${id}-path`}
        value={row.path}
        placeholder={route.path}
        disabled={disabled}
        className="font-mono"
        onChange={(event) => onChange({ ...row, path: event.target.value })}
      />
      <label htmlFor={`${id}-access`}>{t("routes.access")}</label>
      <Select
        id={`${id}-access`}
        value={row.access}
        disabled={disabled}
        onChange={(event) => onChange({ ...row, access: event.target.value })}
      >
        <option value="">{t("routes.accessOwn")}</option>
        <option value="public">{t("routes.accessPublic")}</option>
        <option value="key">{t("routes.accessKey")}</option>
        <option value="user">{t("routes.accessUser")}</option>
        <option value="closed">{t("routes.accessClosed")}</option>
        {row.access.startsWith("role:") && (
          <option value={row.access}>{row.access.slice(5)}</option>
        )}
      </Select>
      <span>{t("routes.rateLimit")}</span>
      <div className="flex items-center gap-2">
        <Input
          aria-label={t("routes.requests", { route: key })}
          inputMode="numeric"
          value={row.requests}
          disabled={disabled}
          className="w-20"
          onChange={(event) => onChange(withLimit(row, { requests: event.target.value }))}
        />
        <span className="text-muted-foreground">{t("routes.per")}</span>
        <Input
          aria-label={t("routes.seconds", { route: key })}
          inputMode="numeric"
          value={row.seconds}
          disabled={disabled}
          className="w-20"
          onChange={(event) => onChange(withLimit(row, { seconds: event.target.value }))}
        />
        <span className="text-muted-foreground">{t("routes.secondsUnit")}</span>
      </div>
    </div>
  );
}
