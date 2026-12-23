import { SECURITY_EVENTS, SECURITY_LOG_PAGE } from "@repo/schemas";
import { keepPreviousData } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { useListPeople, useReadSecurityLog } from "#src/api/generated/api";
import type { ReadSecurityLogParams } from "#src/api/generated/api.schemas";
import { type ActivityOrder, ActivityTable } from "#src/components/accounts/activity-table";
import { FacetMenu } from "#src/components/facet-menu";
import { ListHead, SearchField } from "#src/components/list-head";
import { QueryState, StaleNotice } from "#src/components/load-state";
import { Button } from "#src/components/ui/button";
import { formatCount } from "#src/lib/format";

/** What the address of the Activity tab keeps: the whole query, so that a link or Back lands on it. */
export interface ActivitySearch {
  q?: string | undefined;
  kind?: string | undefined;
  account?: string | undefined;
  actor?: string | undefined;
  period?: "24h" | "7d" | "30d" | undefined;
  sort?: ActivityOrder["sort"] | undefined;
  direction?: ActivityOrder["direction"] | undefined;
  offset?: number | undefined;
}

const PERIODS = ["24h", "7d", "30d"] as const;
const list = (value: string | undefined) => (value ? value.split(",").filter(Boolean) : []);

/** The search is sent once the viewer pauses: each key would otherwise read the whole log. */
function useDebounced<T>(value: T, ms = 250) {
  const [later, setLater] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setLater(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return later;
}

/**
 * The activity of everyone, for the admins (ADR 0061): a search, chips to filter by event, person,
 * author and period, headers that sort, and pages. All of it is asked of the server, which reads the
 * whole log: what the table shows is a window on it, and the count at the end of the chips says how
 * large the log is under the filters.
 */
export function ActivityView({
  search,
  onSearch,
}: {
  search: ActivitySearch;
  /** Writes the address: the page goes back to the first one when a condition changes. */
  onSearch: (next: ActivitySearch) => void;
}) {
  const { t } = useTranslation("accounts");
  const people = useListPeople();
  const [typed, setTyped] = useState(search.q ?? "");
  const words = useDebounced(typed);
  const change = (next: Partial<ActivitySearch>) =>
    onSearch({ ...search, offset: undefined, ...next });
  // The debounced words reach the address; an address changed from outside (Back) reaches the box.
  useEffect(() => {
    if ((search.q ?? "") !== words.trim()) {
      onSearch({ ...search, offset: undefined, q: words.trim() || undefined });
    }
    // Only the words that settled are written: the address follows them, not the reverse.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [words]);
  useEffect(() => setTyped(search.q ?? ""), [search.q]);

  const order: ActivityOrder = {
    sort: search.sort ?? "when",
    direction: search.direction ?? "desc",
  };
  const offset = search.offset ?? 0;
  const params: ReadSecurityLogParams = {
    ...(search.q && { q: search.q }),
    ...(search.kind && { kind: search.kind }),
    ...(search.account && { account: search.account }),
    ...(search.actor && { actor: search.actor }),
    ...(search.period && { period: search.period }),
    sort: order.sort,
    direction: order.direction,
    offset,
  };
  const log = useReadSecurityLog(params, { query: { placeholderData: keepPreviousData } });
  const accounts = (people.data?.people ?? []).map((person) => ({
    value: person.id,
    label: person.name,
  }));
  const state = people.data ? "ready" : people.isError ? "error" : "loading";
  const filtered = Boolean(
    search.q || search.kind || search.account || search.actor || search.period,
  );
  const total = log.data?.total;
  const shown = log.data?.events.length ?? 0;
  useEffect(() => {
    // Past the end: go to the last page that holds lines, or the first when nothing matches.
    if (total !== undefined && shown === 0 && offset > 0) {
      const last = Math.max(0, Math.ceil(total / SECURITY_LOG_PAGE) - 1) * SECURITY_LOG_PAGE;
      onSearch({ ...search, offset: last > 0 ? last : undefined });
    }
    // Written once the answer is in: `search` and `onSearch` change with every address.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [total, shown, offset]);
  return (
    <div className="flex flex-col gap-3">
      <ListHead
        search={
          <SearchField
            label={t("activity.searchLabel")}
            placeholder={t("activity.searchPlaceholder")}
            value={typed}
            onChange={setTyped}
            maxLength={200}
          />
        }
        filters={
          <>
            <FacetMenu
              label={t("activity.filters.event")}
              values={list(search.kind)}
              options={SECURITY_EVENTS.map((kind) => ({
                value: kind,
                label: t(`activity.kinds.${kind}`),
              }))}
              onChange={(values) => change({ kind: values.join(",") || undefined })}
            />
            <FacetMenu
              label={t("activity.filters.person")}
              values={list(search.account)}
              options={accounts}
              state={state}
              onChange={(values) => change({ account: values.join(",") || undefined })}
            />
            <FacetMenu
              label={t("activity.filters.actor")}
              values={list(search.actor)}
              options={accounts}
              state={state}
              onChange={(values) => change({ actor: values.join(",") || undefined })}
            />
            <FacetMenu
              single
              label={t("activity.filters.period")}
              values={search.period ? [search.period] : []}
              options={PERIODS.map((period) => ({
                value: period,
                label: t(`activity.periods.${period}`),
              }))}
              onChange={(values) =>
                change({ period: (values[0] as ActivitySearch["period"]) || undefined })
              }
            />
          </>
        }
        note={
          total === undefined
            ? undefined
            : shown === 0
              ? t("activity.countAll", { total: formatCount(total) })
              : t("activity.count", {
                  from: formatCount(offset + 1),
                  to: formatCount(offset + shown),
                  total: formatCount(total),
                })
        }
      />
      <StaleNotice query={log}>{t("activity.failed")}</StaleNotice>
      <QueryState query={log} loading={t("activity.loading")} error={t("activity.failed")}>
        {({ events }) =>
          events.length === 0 ? (
            <p className="rounded-lg border px-4 py-3 text-sm text-muted-foreground">
              {filtered ? t("activity.noMatch") : t("activity.none")}
            </p>
          ) : (
            <ActivityTable
              events={events}
              order={order}
              onOrder={(next) => change({ sort: next.sort, direction: next.direction })}
            />
          )
        }
      </QueryState>
      {total !== undefined && total > SECURITY_LOG_PAGE && (
        <nav aria-label={t("activity.pager.label")} className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={offset === 0}
            onClick={() =>
              onSearch({ ...search, offset: Math.max(0, offset - SECURITY_LOG_PAGE) || undefined })
            }
          >
            <ArrowLeft aria-hidden /> {t("activity.pager.newer")}
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={offset + shown >= total}
            onClick={() => onSearch({ ...search, offset: offset + SECURITY_LOG_PAGE })}
          >
            {t("activity.pager.older")} <ArrowRight aria-hidden />
          </Button>
        </nav>
      )}
    </div>
  );
}
