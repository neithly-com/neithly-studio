import {
  ExternalLink,
  ShieldAlert,
  ShieldCheck,
  ShieldQuestion,
  TriangleAlert,
} from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import type { ReadPackage200 } from "#src/api/generated/api.schemas";
import { Button } from "#src/components/ui/button";
import { cn } from "#src/lib/utils";

const SEVERITIES = ["critical", "high", "moderate", "low", "info"] as const;

/**
 * What to know before trusting a package, as the mockup of the page has it: a summary that never
 * says "safe" when the registry did not answer, one row per known flaw with its way out, then the
 * script it runs at install, its deprecation and its licence.
 */
export function PackageSecurity({
  details,
  blocked,
  busy,
  onFix,
}: {
  details: ReadPackage200;
  /** Why nothing can be changed, if nothing can. */
  blocked: string | undefined;
  busy: boolean;
  /** Goes to the nearest later version that has no known flaw. */
  onFix: (version: string) => void;
}) {
  const { t } = useTranslation("packages");
  const scripts = Object.entries(details.installScripts);
  const advisories = details.advisories;
  const counts = SEVERITIES.flatMap((severity) => {
    const count = advisories?.filter((advisory) => advisory.severity === severity).length ?? 0;
    return count > 0 ? [{ severity, count }] : [];
  });
  const serious = counts.some(({ severity }) => severity === "critical" || severity === "high");
  return (
    <div className="flex flex-col gap-6">
      <section
        aria-label={t("page.advisories.title")}
        className={cn(
          "flex flex-col gap-3 rounded-lg border p-4",
          advisories !== null && advisories.length > 0 && serious && "border-destructive/40",
        )}
      >
        <p className="flex items-center gap-2 text-sm font-medium">
          {advisories === null ? (
            <>
              <ShieldQuestion aria-hidden className="size-4 text-muted-foreground" />
              {t("page.securityTab.unknown")}
            </>
          ) : advisories.length === 0 ? (
            <>
              <ShieldCheck aria-hidden className="text-status-success size-4" />
              {t("page.securityTab.none", { version: details.version })}
            </>
          ) : (
            <>
              <ShieldAlert
                aria-hidden
                className={cn("size-4", serious ? "text-destructive" : "text-status-waiting")}
              />
              {t("page.securityTab.found", { count: advisories.length, version: details.version })}
            </>
          )}
        </p>
        {counts.length > 0 && (
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            {counts.map(({ severity, count }) => (
              <li key={severity}>
                <span className="font-medium text-foreground">{count}</span>{" "}
                {t(`page.advisories.severity.${severity}`).toLowerCase()}
              </li>
            ))}
          </ul>
        )}
        {advisories !== null && advisories.length > 0 && (
          <ul className="flex flex-col gap-1.5">
            {advisories.map((advisory) => (
              <li
                key={advisory.id}
                className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border px-3 py-2 text-sm"
              >
                <span
                  className={cn(
                    "w-20 shrink-0 text-xs font-medium",
                    advisory.severity === "critical" || advisory.severity === "high"
                      ? "text-destructive"
                      : "text-status-waiting",
                  )}
                >
                  {t(`page.advisories.severity.${advisory.severity}`)}
                </span>
                <span className="min-w-0 flex-1">
                  {advisory.url ? (
                    <a
                      href={advisory.url}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="inline-flex items-center gap-1 text-primary underline underline-offset-2"
                    >
                      {advisory.title}
                      <ExternalLink aria-hidden className="size-3" />
                    </a>
                  ) : (
                    advisory.title
                  )}
                </span>
                <span className="text-xs text-muted-foreground">
                  {t("page.securityTab.touches", { version: details.version })}
                </span>
              </li>
            ))}
          </ul>
        )}
        {advisories !== null && advisories.length > 0 && details.fixedVersion && (
          <div className="flex flex-col items-start gap-1">
            <Button
              variant="outline"
              size="sm"
              disabled={blocked !== undefined || busy}
              onClick={() => onFix(details.fixedVersion!)}
            >
              {t("page.securityTab.fix", { version: details.fixedVersion })}
            </Button>
            <p className="text-xs text-muted-foreground">
              {t("page.securityTab.fixNote", { version: details.fixedVersion })}
            </p>
          </div>
        )}
        {advisories === null && (
          <p className="text-xs text-muted-foreground">{t("page.advisories.unknown")}</p>
        )}
      </section>

      <Block title={t("page.securityTab.scripts")}>
        {scripts.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("page.scripts.none")}</p>
        ) : (
          <>
            <p className="flex items-center gap-2 text-sm font-medium">
              <ShieldAlert aria-hidden className="size-4 text-status-waiting" />
              {t("page.scripts.title", { name: details.name })}
            </p>
            <ul className="font-mono text-xs">
              {scripts.map(([hook, command]) => (
                <li key={hook}>
                  {hook}: {command}
                </li>
              ))}
            </ul>
            <p className="text-sm text-muted-foreground">{t("page.scripts.blocked")}</p>
            <p className="text-sm text-muted-foreground">{t("page.scripts.image")}</p>
          </>
        )}
      </Block>

      {details.deprecated && (
        <Block title={t("page.securityTab.deprecated")}>
          <p role="alert" className="flex items-start gap-2 text-sm text-status-waiting">
            <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
            {details.deprecated}
          </p>
        </Block>
      )}

      <Block title={t("page.securityTab.license")}>
        <p className="text-sm">{details.license ?? t("page.securityTab.noLicense")}</p>
        {details.flags.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("page.noFlags")}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {details.flags.map((flag) => (
              <li key={flag} className="flex items-start gap-2 text-sm">
                <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-status-waiting" />
                {t(`page.flags.${flag}`)}
              </li>
            ))}
          </ul>
        )}
      </Block>
    </div>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-1.5">
      <h3 className="text-sm font-medium">{title}</h3>
      {children}
    </section>
  );
}
