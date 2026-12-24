import { ArrowDownToLine, ChevronRight, Search, TriangleAlert, Undo2 } from "lucide-react";
import { type ReactNode, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "#src/components/ui/button";
import { Checkbox } from "#src/components/ui/checkbox";
import { Input } from "#src/components/ui/input";
import { ValueChip } from "#src/components/ui/value-chip";
import { cn } from "#src/lib/utils";
import { compareVersions, jumpBetween, parseVersion } from "#src/lib/versions";

export interface VersionRow {
  version: string;
  /** An ISO date; null when the registry does not say. */
  date: string | null;
  deprecated?: boolean;
  revoked?: boolean;
  /** How many known flaws touch this very version; undefined when the tool does not know. */
  flaws?: number | undefined;
  /** What opens under the row: release notes, changed dependencies, requirements, size. */
  detail?: ReactNode;
}

/** Rows drawn at once in an open group: a list of hundreds stays light, the rest is one click away. */
const PAGE = 40;

/**
 * The versions of an extension or of a package, one row each: grouped by major version (the
 * group of the installed one open, the others folded), searchable, pre-releases hidden until asked,
 * and a button to switch to a version in either direction (a way back asks first). Only open
 * groups are drawn, and only `PAGE` rows of each.
 */
export function VersionList({
  rows,
  installed,
  canSwitch,
  busy,
  onSwitch,
  formatDate,
}: {
  rows: readonly VersionRow[];
  installed: string | undefined;
  /** False for a reader, or when nothing can be done here: the buttons are left out. */
  canSwitch: boolean;
  busy?: boolean;
  onSwitch: (version: string) => void;
  formatDate: (date: string) => string;
}) {
  const { t } = useTranslation("common");
  const [query, setQuery] = useState("");
  const [pre, setPre] = useState(false);
  const [opened, setOpened] = useState<string>();
  const [folded, setFolded] = useState<Record<number, boolean>>({});
  const [more, setMore] = useState<Record<number, number>>({});
  const [confirming, setConfirming] = useState<string>();

  const sorted = useMemo(
    () => [...rows].sort((a, b) => compareVersions(b.version, a.version)),
    [rows],
  );
  const latest = sorted.find(
    (row) => !parseVersion(row.version).prerelease && !row.revoked,
  )?.version;
  const hiddenPre = sorted.filter((row) => parseVersion(row.version).prerelease).length;
  const needle = query.trim().toLowerCase();
  const shown = sorted.filter(
    (row) =>
      (pre || row.version === installed || !parseVersion(row.version).prerelease) &&
      row.version.toLowerCase().includes(needle),
  );
  const groups = new Map<number, VersionRow[]>();
  for (const row of shown) {
    const major = parseVersion(row.version).major;
    groups.set(major, [...(groups.get(major) ?? []), row]);
  }
  const installedMajor = installed === undefined ? undefined : parseVersion(installed).major;
  // A search opens every group that has a match; otherwise the installed one and the newest.
  const isFolded = (major: number) =>
    folded[major] ?? (needle === "" && major !== installedMajor && major !== [...groups.keys()][0]);

  return (
    <div className="@container flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <label className="relative flex min-w-48 flex-1 items-center">
          <span className="sr-only">{t("versions.search")}</span>
          <Search
            aria-hidden
            className="pointer-events-none absolute left-2.5 size-4 text-muted-foreground"
          />
          <Input
            type="search"
            value={query}
            placeholder={t("versions.search")}
            autoComplete="off"
            spellCheck={false}
            className="pl-8"
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={pre} onChange={(event) => setPre(event.target.checked)} />
          {t("versions.showPre")}
        </label>
      </div>
      <p className="text-xs text-muted-foreground">
        {t("versions.count", { count: shown.length })}
        {!pre && hiddenPre > 0 && ` · ${t("versions.hiddenPre", { count: hiddenPre })}`}
      </p>
      {shown.length === 0 ? (
        <p className="rounded-md border border-dashed px-3 py-6 text-sm text-muted-foreground">
          {rows.length === 0 ? t("versions.empty") : t("versions.none")}
        </p>
      ) : (
        [...groups.entries()].map(([major, list]) => {
          const closed = isFolded(major);
          const limit = more[major] ?? PAGE;
          return (
            <section
              key={major}
              aria-label={t("versions.group", { major })}
              className="flex flex-col gap-1"
            >
              <button
                type="button"
                aria-expanded={!closed}
                onClick={() => setFolded({ ...folded, [major]: !closed })}
                className="flex items-center gap-2 rounded py-1 text-left text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ChevronRight
                  aria-hidden
                  className={cn(
                    "size-4 text-muted-foreground transition-transform",
                    !closed && "rotate-90",
                  )}
                />
                {t("versions.group", { major })}
                <span className="font-normal text-muted-foreground">
                  · {t("versions.count", { count: list.length })}
                </span>
              </button>
              {!closed && (
                <ul className="flex flex-col gap-1">
                  {list.slice(0, limit).map((row) => {
                    const isInstalled = row.version === installed;
                    const back =
                      installed !== undefined && compareVersions(row.version, installed) < 0;
                    const open = opened === row.version;
                    return (
                      <li
                        key={row.version}
                        className={cn(
                          "group rounded-md border",
                          isInstalled && "border-status-success/40 bg-muted/30",
                        )}
                      >
                        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 py-1 pr-2 pl-2 @xl:grid-cols-[minmax(0,1fr)_5.5rem_5.5rem_9.5rem]">
                          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                            <button
                              type="button"
                              aria-expanded={open}
                              aria-label={t("versions.detail", { version: row.version })}
                              onClick={() => setOpened(open ? undefined : row.version)}
                              className="flex min-w-0 items-center gap-2 rounded text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <ChevronRight
                                aria-hidden
                                className={cn(
                                  "size-4 shrink-0 text-muted-foreground transition-transform",
                                  open && "rotate-90",
                                )}
                              />
                              <span
                                className={cn(
                                  "font-mono text-sm font-medium",
                                  row.revoked && "line-through",
                                )}
                              >
                                {row.version}
                              </span>
                            </button>
                            <span className="flex flex-wrap items-center gap-1">
                              {isInstalled && (
                                <Tag tone="success">{t("versions.tag.installed")}</Tag>
                              )}
                              {row.version === latest && (
                                <Tag tone="primary">{t("versions.tag.latest")}</Tag>
                              )}
                              {parseVersion(row.version).prerelease && (
                                <Tag>{t("versions.tag.prerelease")}</Tag>
                              )}
                              {row.deprecated && (
                                <Tag tone="warning">{t("versions.tag.deprecated")}</Tag>
                              )}
                              {row.revoked && <Tag tone="danger">{t("versions.tag.revoked")}</Tag>}
                              {row.flaws !== undefined && row.flaws > 0 && (
                                <Tag tone="warning">
                                  <TriangleAlert aria-hidden className="size-3" />
                                  {t("versions.flaw", { count: row.flaws })}
                                </Tag>
                              )}
                            </span>
                            <span className="text-xs text-muted-foreground tabular-nums @xl:hidden">
                              {[
                                row.date === null ? undefined : formatDate(row.date),
                                installed !== undefined && !isInstalled
                                  ? t(`versions.jump.${jumpBetween(row.version, installed)}`)
                                  : undefined,
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </span>
                          </div>
                          <span className="hidden @xl:block">
                            {installed !== undefined && !isInstalled && (
                              <ValueChip className="font-sans">
                                {t(`versions.jump.${jumpBetween(row.version, installed)}`)}
                              </ValueChip>
                            )}
                          </span>
                          <span className="hidden text-xs text-muted-foreground tabular-nums @xl:block">
                            {row.date === null ? "" : formatDate(row.date)}
                          </span>
                          <span className="flex justify-end">
                            {isInstalled ? (
                              <span className="px-2 text-xs text-muted-foreground">
                                {t("versions.current")}
                              </span>
                            ) : !canSwitch || row.revoked ? null : confirming === row.version ? (
                              <span className="flex gap-1">
                                <Button
                                  size="xs"
                                  variant="outline"
                                  onClick={() => setConfirming(undefined)}
                                >
                                  {t("versions.cancel")}
                                </Button>
                                <Button
                                  size="xs"
                                  disabled={busy}
                                  onClick={() => {
                                    setConfirming(undefined);
                                    onSwitch(row.version);
                                  }}
                                >
                                  {t("versions.confirm")}
                                </Button>
                              </span>
                            ) : (
                              <Button
                                size="xs"
                                disabled={busy}
                                variant={row.version === latest ? "default" : "ghost"}
                                className={cn(
                                  row.version !== latest &&
                                    "text-muted-foreground group-hover:text-foreground focus-visible:text-foreground",
                                )}
                                onClick={() =>
                                  back ? setConfirming(row.version) : onSwitch(row.version)
                                }
                              >
                                {back ? <Undo2 aria-hidden /> : <ArrowDownToLine aria-hidden />}
                                {t(back ? "versions.backTo" : "versions.switchTo", {
                                  version: row.version,
                                })}
                              </Button>
                            )}
                          </span>
                        </div>
                        {confirming === row.version && (
                          <p
                            role="alert"
                            className="border-t px-3 py-2 text-xs text-status-waiting"
                          >
                            {t("versions.confirmBack", { version: row.version })}
                          </p>
                        )}
                        {open && <div className="border-t px-4 py-3 text-sm">{row.detail}</div>}
                      </li>
                    );
                  })}
                  {list.length > limit && (
                    <li>
                      <Button
                        size="xs"
                        variant="ghost"
                        onClick={() => setMore({ ...more, [major]: limit + PAGE })}
                      >
                        {t("versions.more", { count: Math.min(PAGE, list.length - limit) })}
                      </Button>
                    </li>
                  )}
                </ul>
              )}
            </section>
          );
        })
      )}
    </div>
  );
}

const TONES = {
  success: "border-status-success/40 text-status-success",
  primary: "border-primary/50 text-primary",
  warning: "border-status-waiting/50 text-status-waiting",
  danger: "border-destructive/50 text-destructive",
  none: "text-muted-foreground",
} as const;

function Tag({ tone = "none", children }: { tone?: keyof typeof TONES; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md border px-1.5 text-xs leading-5",
        TONES[tone],
      )}
    >
      {children}
    </span>
  );
}
