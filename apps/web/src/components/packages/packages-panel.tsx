import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Package, Search } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { getSearchPackagesQueryOptions } from "#src/api/generated/api";
import { versionOf } from "#src/components/packages/manifests";
import { useInstalled } from "#src/components/packages/use-installed";
import { Input } from "#src/components/ui/input";
import { cn } from "#src/lib/utils";

/** What the panel and the page of a package agree on: which package, read where. */
export interface PackageChoice {
  name: string;
  /** The version a result of the search names; none for an installed package: the latest. */
  version?: string | undefined;
}

function useDebounced<T>(value: T, ms = 300) {
  const [later, setLater] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setLater(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return later;
}

const row =
  "flex w-full items-start gap-2 px-3 py-2 text-left text-sm outline-none hover:bg-accent focus-visible:inset-ring-2 focus-visible:inset-ring-ring aria-pressed:bg-accent";

/**
 * The « Paquets » side of the editor (ADR 0089): the search in npm above, the packages of each
 * manifest of the branch below. A package opens as a page where the code is, as an extension does
 * in VS Code.
 */
export function PackagesPanel({
  projectId,
  branch,
  chosen,
  onChoose,
}: {
  projectId: string;
  branch: string;
  chosen: PackageChoice | undefined;
  onChoose: (choice: PackageChoice) => void;
}) {
  const { t } = useTranslation("packages");
  const [typed, setTyped] = useState("");
  const text = useDebounced(typed.trim());
  const found = useQuery({
    ...getSearchPackagesQueryOptions(projectId, { text }),
    enabled: text.length >= 2,
    placeholderData: keepPreviousData,
  });
  const installed = useInstalled(projectId, branch);
  const listId = useId();
  const empty = installed.targets.every((entry) => entry.dependencies.length === 0);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="relative shrink-0 p-2">
        <Search
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-4.5 size-3.5 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          type="search"
          aria-label={t("search.label")}
          placeholder={t("search.placeholder")}
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          className="pl-7"
        />
      </div>
      <div className="min-h-0 flex-1 overflow-auto" data-scroll="">
        {text.length >= 2 && (
          <section aria-labelledby={`${listId}-found`} className="border-b pb-1">
            <h3
              id={`${listId}-found`}
              className="px-3 pt-1 pb-1 text-xs font-medium text-muted-foreground"
            >
              {t("search.results")}
            </h3>
            {found.data ? (
              found.data.hits.length === 0 ? (
                <p className="px-3 py-2 text-sm text-muted-foreground">{t("search.none")}</p>
              ) : (
                <ul>
                  {found.data.hits.map((hit) => (
                    <li key={hit.name}>
                      <button
                        type="button"
                        aria-pressed={chosen?.name === hit.name}
                        className={row}
                        onClick={() => onChoose({ name: hit.name, version: hit.version })}
                      >
                        <Package
                          aria-hidden
                          className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">{hit.name}</span>
                          {hit.description && (
                            <span className="line-clamp-2 text-xs text-muted-foreground">
                              {hit.description}
                            </span>
                          )}
                        </span>
                        <span className="shrink-0 font-mono text-xs text-muted-foreground">
                          {hit.version}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )
            ) : found.isError ? (
              <p role="alert" className="px-3 py-2 text-sm text-destructive">
                {t("search.failed")}
              </p>
            ) : (
              <p className="px-3 py-2 text-sm text-muted-foreground">{t("search.reading")}</p>
            )}
          </section>
        )}
        <section aria-label={t("installed.heading")} className="pb-2">
          {installed.loading ? (
            <p className="px-3 py-2 text-sm text-muted-foreground">{t("installed.reading")}</p>
          ) : empty ? (
            <p className="px-3 py-2 text-sm text-muted-foreground">{t("installed.none")}</p>
          ) : (
            installed.targets
              .filter((entry) => entry.dependencies.length > 0)
              .map((entry) => (
                <div key={entry.target}>
                  <h3 className="flex items-baseline gap-2 px-3 pt-2 pb-1 text-xs font-medium text-muted-foreground">
                    <span>{entry.target === "." ? t("installed.root") : entry.target}</span>
                  </h3>
                  <ul>
                    {entry.dependencies.map((dependency) => (
                      <li key={dependency.name}>
                        <button
                          type="button"
                          aria-pressed={chosen?.name === dependency.name}
                          className={cn(row, "items-center")}
                          onClick={() => onChoose({ name: dependency.name })}
                        >
                          <span className="min-w-0 flex-1 truncate">{dependency.name}</span>
                          {dependency.dev && (
                            <span className="rounded bg-muted px-1 text-xs text-muted-foreground">
                              {t("installed.dev")}
                            </span>
                          )}
                          <span className="shrink-0 font-mono text-xs text-muted-foreground">
                            {versionOf(dependency.range)}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ))
          )}
        </section>
      </div>
    </div>
  );
}
