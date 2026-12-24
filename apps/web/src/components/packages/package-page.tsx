import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ExternalLink, ShieldAlert, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import {
  getListDraftsQueryKey,
  getReadDraftQueryKey,
  searchRepository,
  useChangePackage,
  useDiscardDraft,
  useReadPackage,
} from "#src/api/generated/api";
import type { ReadPackage200 } from "#src/api/generated/api.schemas";
import { DetailLayout, InfoColumn, safeLink } from "#src/components/detail-layout";
import { importersOf, versionOf } from "#src/components/packages/manifests";
import type { PackageChoice } from "#src/components/packages/packages-panel";
import type { InstalledTarget } from "#src/components/packages/use-installed";
import { PackageVersionDetail } from "#src/components/packages/version-detail";
import { githubRepository, Readme } from "#src/components/readme";
import { repositoryRefusal } from "#src/components/repository-refusal";
import { Button } from "#src/components/ui/button";
import { Select } from "#src/components/ui/select";
import { VersionList } from "#src/components/version-list";
import { useIsAdmin } from "#src/lib/rights";
import { cn } from "#src/lib/utils";

type Part = "readme" | "versions" | "dependencies" | "security";
const PARTS = ["readme", "versions", "dependencies", "security"] as const satisfies Part[];

function Link({ href, children }: { href: string; children: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer noopener"
      className="inline-flex items-center gap-1 text-primary underline-offset-2 hover:underline"
    >
      {children}
      <ExternalLink aria-hidden className="size-3" />
    </a>
  );
}

function Dependencies({ title, entries }: { title: string; entries: Record<string, string> }) {
  const list = Object.entries(entries);
  if (list.length === 0) return null;
  return (
    <section className="flex flex-col gap-1">
      <h3 className="text-sm font-medium">{title}</h3>
      <ul className="flex flex-col gap-0.5 text-sm">
        {list.map(([name, range]) => (
          <li key={name} className="flex gap-2">
            <span>{name}</span>
            <span className="font-mono text-xs text-muted-foreground">{range}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Security: the scripts that run at install, and what the checks of the server flag. */
function Security({ details, name }: { details: ReadPackage200; name: string }) {
  const { t } = useTranslation("packages");
  const scripts = Object.entries(details.installScripts);
  return (
    <div className="flex flex-col gap-4">
      <section className="flex flex-col gap-1">
        <h3 className="flex items-center gap-2 text-sm font-medium">
          {scripts.length > 0 && <ShieldAlert aria-hidden className="size-4 text-amber-500" />}
          {scripts.length > 0 ? t("page.scripts.title", { name }) : t("page.scripts.none")}
        </h3>
        {scripts.length > 0 && (
          <>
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
      </section>
      <section className="flex flex-col gap-1">
        <h3 className="text-sm font-medium">{t("page.advisories.title")}</h3>
        {details.advisories === null ? (
          <p className="text-sm text-muted-foreground">{t("page.advisories.unknown")}</p>
        ) : details.advisories.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("page.advisories.none")}</p>
        ) : (
          <ul className="flex flex-col gap-1 text-sm">
            {details.advisories.map((advisory) => (
              <li key={advisory.id} className="flex items-start gap-2">
                <ShieldAlert
                  aria-hidden
                  className={cn(
                    "mt-0.5 size-4 shrink-0",
                    advisory.severity === "critical" || advisory.severity === "high"
                      ? "text-destructive"
                      : "text-amber-500",
                  )}
                />
                <span>
                  <span className="font-medium">
                    {t(`page.advisories.severity.${advisory.severity}`)}
                  </span>
                  {": "}
                  {advisory.url ? (
                    <Link href={advisory.url}>{advisory.title}</Link>
                  ) : (
                    advisory.title
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      {details.flags.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("page.noFlags")}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {details.flags.map((flag) => (
            <li key={flag} className="flex items-start gap-2 text-sm">
              <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-amber-500" />
              {t(`page.flags.${flag}`)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * The page of a package where the code is, as VS Code shows an extension (ADR 0089): its readme and
 * what to know of it beside the « Installer dans » bar that adds, updates or removes it in one
 * commit. The readme is drawn as npm draws it, its HTML sanitised (components/readme.tsx).
 */
export function PackagePage({
  projectId,
  branch,
  choice,
  installed,
  blocked,
  onClose,
}: {
  projectId: string;
  branch: string;
  choice: PackageChoice;
  installed: InstalledTarget[];
  /** Why this branch or this role cannot change packages, if it cannot. */
  blocked: string | undefined;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation("packages");
  const queryClient = useQueryClient();
  const [part, setPart] = useState<Part>("readme");
  const details = useReadPackage(projectId, {
    name: choice.name,
    ...(choice.version ? { version: choice.version } : {}),
  });
  const data = details.data;
  const where = installed.flatMap((entry) => {
    const found = entry.dependencies.find((dependency) => dependency.name === choice.name);
    return found ? [{ target: entry.target, ...found }] : [];
  });
  const targets = installed.map((entry) => entry.target);
  const [target, setTarget] = useState<string>();
  const chosen = target ?? where[0]?.target ?? targets.find((entry) => entry !== ".") ?? ".";
  const here = where.find((entry) => entry.target === chosen);
  const [dev, setDev] = useState(false);
  const admin = useIsAdmin();
  // Only an admin allows the install script of a package (ADR 0089): the others get it blocked.
  const [allow, setAllow] = useState(false);
  // A confirmation the person must answer before the change runs.
  const [asking, setAsking] = useState<"flaw" | "imports">();
  const change = useChangePackage();
  const usage = useQuery({
    queryKey: ["packageUsage", projectId, branch, choice.name],
    queryFn: ({ signal }) =>
      searchRepository(projectId, { branch, query: choice.name }, { signal }),
    enabled: here !== undefined,
    staleTime: 30_000,
  });
  const importers = usage.data ? importersOf(usage.data.files, choice.name, chosen) : [];
  const running = change.isPending;
  const sameVersion = here !== undefined && versionOf(here.range) === data?.version;
  const discard = useDiscardDraft();
  // The drafts the change wrote: the list of the editor and the packages panel read them again.
  const refreshed = () => {
    void queryClient.invalidateQueries({ queryKey: getListDraftsQueryKey(projectId) });
    void queryClient.invalidateQueries({ queryKey: getReadDraftQueryKey(projectId) });
  };
  const run = (action: "add" | "update" | "remove", version?: string) =>
    change.mutate(
      {
        projectId,
        data: {
          branch,
          action,
          name: choice.name,
          target: chosen,
          ...(version ? { version } : {}),
          ...(action === "add" ? { dev } : {}),
          ...(admin && allow && action !== "remove" ? { allowScripts: [choice.name] } : {}),
        },
      },
      { onSettled: refreshed },
    );
  const criticalFlaw = data?.advisories?.find((advisory) => advisory.severity === "critical");
  const ask = (action: "add" | "update" | "remove", version?: string) => {
    if (action !== "remove" && criticalFlaw) return setAsking("flaw");
    if (action === "remove" && importers.length > 0) return setAsking("imports");
    run(action, version);
  };
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-2 border-b px-4 py-2">
        <Button variant="ghost" size="sm" onClick={onClose}>
          <ArrowLeft aria-hidden /> {t("page.close")}
        </Button>
      </div>
      {data === undefined ? (
        <p role={details.isError ? "alert" : "status"} className="p-6 text-sm">
          {details.isError
            ? (details.error as { status?: number }).status === 404
              ? t("page.missing")
              : `${t("page.failed")} ${repositoryRefusal(details.error)}`
            : t("page.reading")}
        </p>
      ) : (
        <>
          <div data-scroll="" className="min-h-0 flex-1 overflow-auto">
            <DetailLayout
              className="p-6"
              aside={
                <InfoColumn
                  facts={[
                    [t("page.info.version"), data.version],
                    [
                      t("page.info.published"),
                      data.publishedAt
                        ? new Date(data.publishedAt).toLocaleDateString(i18n.language)
                        : t("page.unknown"),
                    ],
                    [t("page.info.license"), data.license ?? t("page.unknown")],
                    [t("page.info.maintainers"), data.maintainers],
                  ]}
                  links={[
                    ...(safeLink(data.homepage)
                      ? [{ kind: "site" as const, href: safeLink(data.homepage)! }]
                      : []),
                    ...(safeLink(data.repository)
                      ? [{ kind: "repository" as const, href: safeLink(data.repository)! }]
                      : []),
                  ]}
                />
              }
            >
              <header className="flex flex-col gap-1">
                <h2 className="text-xl font-semibold">
                  {data.name}{" "}
                  <span className="font-mono text-sm font-normal text-muted-foreground">
                    {data.version}
                  </span>
                </h2>
                {data.description && <p className="text-sm">{data.description}</p>}
                {data.deprecated && (
                  <p className="flex items-start gap-2 text-sm text-amber-600">
                    <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
                    {data.deprecated}
                  </p>
                )}
                <p className="text-xs text-muted-foreground">
                  {[
                    data.types === "included" ? t("page.types.included") : t("page.types.none"),
                    data.weeklyDownloads === null
                      ? undefined
                      : t("page.downloads", {
                          count: data.weeklyDownloads.toLocaleString(i18n.language),
                        }),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                {here && (
                  <p className="text-xs text-muted-foreground">
                    {t("page.installedIn", {
                      where: here.target === "." ? t("page.projectRoot") : here.target,
                    })}
                    {usage.data && ` · ${t("page.usedIn", { count: importers.length })}`}
                  </p>
                )}
              </header>
              <div role="tablist" aria-label={t("page.tabs")} className="flex gap-1 border-b">
                {PARTS.map((value) => (
                  <button
                    key={value}
                    type="button"
                    role="tab"
                    aria-selected={part === value}
                    className={cn(
                      "-mb-px border-b-2 px-3 py-1.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      part === value
                        ? "border-primary font-medium"
                        : "border-transparent text-muted-foreground hover:text-foreground",
                    )}
                    onClick={() => setPart(value)}
                  >
                    {t(`page.${value}`)}
                  </button>
                ))}
              </div>
              {part === "readme" &&
                (data.readme ? (
                  <Readme source={data.readme} repository={githubRepository(data.repository)} />
                ) : (
                  <p className="text-sm text-muted-foreground">{t("page.noReadme")}</p>
                ))}
              {part === "versions" && (
                <VersionList
                  rows={data.versions.map((entry) => ({
                    version: entry.version,
                    date: entry.publishedAt,
                    // Only the version this page reads has its advisories: nothing is said of the others.
                    flaws:
                      entry.version === data.version ? (data.advisories?.length ?? 0) : undefined,
                    detail: (
                      <PackageVersionDetail
                        projectId={projectId}
                        name={choice.name}
                        version={entry.version}
                        installed={here === undefined ? undefined : versionOf(here.range)}
                        repository={data.repository}
                      />
                    ),
                  }))}
                  installed={here === undefined ? undefined : versionOf(here.range)}
                  canSwitch={!blocked}
                  busy={running}
                  onSwitch={(version) => ask(here ? "update" : "add", version)}
                  formatDate={(date) => new Date(date).toLocaleDateString(i18n.language)}
                />
              )}
              {part === "dependencies" &&
                (Object.keys(data.dependencies).length +
                  Object.keys(data.peerDependencies).length ===
                0 ? (
                  <p className="text-sm text-muted-foreground">{t("page.noDependencies")}</p>
                ) : (
                  <div className="flex flex-col gap-4">
                    <Dependencies
                      title={t("page.dependenciesHeading")}
                      entries={data.dependencies}
                    />
                    <Dependencies title={t("page.peerHeading")} entries={data.peerDependencies} />
                  </div>
                ))}
              {part === "security" && <Security details={data} name={data.name} />}
            </DetailLayout>
          </div>
          <footer className="flex shrink-0 flex-wrap items-center gap-3 border-t px-6 py-3">
            {blocked ? (
              <p className="text-sm text-muted-foreground">{blocked}</p>
            ) : asking ? (
              <div
                role="alertdialog"
                aria-label={t(`page.confirm.${asking}.title`)}
                className="flex w-full flex-col gap-2"
              >
                <p className="flex items-start gap-2 text-sm font-medium">
                  <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-amber-500" />
                  {asking === "flaw"
                    ? t("page.confirm.flaw.title", { name: data.name, version: data.version })
                    : t("page.confirm.imports.title", { count: importers.length, name: data.name })}
                </p>
                {asking === "flaw" && criticalFlaw && (
                  <p className="text-sm text-muted-foreground">{criticalFlaw.title}</p>
                )}
                {asking === "imports" && (
                  <ul className="font-mono text-xs text-muted-foreground">
                    {importers.slice(0, 5).map((importer) => (
                      <li key={importer.path}>
                        {importer.path}:{importer.line}
                      </li>
                    ))}
                    {importers.length > 5 && (
                      <li>{t("page.confirm.imports.more", { count: importers.length - 5 })}</li>
                    )}
                  </ul>
                )}
                <div className="flex gap-2">
                  <Button variant="outline" onClick={() => setAsking(undefined)}>
                    {t("page.confirm.cancel")}
                  </Button>
                  {asking === "flaw" && data.fixedVersion && (
                    <Button
                      onClick={() => {
                        setAsking(undefined);
                        run(here ? "update" : "add", data.fixedVersion ?? undefined);
                      }}
                    >
                      {t(here ? "page.confirm.flaw.updateFixed" : "page.confirm.flaw.addFixed", {
                        version: data.fixedVersion,
                      })}
                    </Button>
                  )}
                  <Button
                    variant={
                      asking === "flaw"
                        ? data.fixedVersion
                          ? "outline"
                          : "default"
                        : "destructive"
                    }
                    onClick={() => {
                      const kind = asking;
                      setAsking(undefined);
                      if (kind === "imports") run("remove");
                      else run(here ? "update" : "add", data.version);
                    }}
                  >
                    {asking === "flaw"
                      ? here
                        ? t("page.confirm.flaw.updateAnyway")
                        : t("page.confirm.flaw.addAnyway")
                      : t("page.confirm.imports.removeAnyway")}
                  </Button>
                </div>
              </div>
            ) : (
              <>
                <label className="flex items-center gap-2 text-sm">
                  {t("page.install.where")}
                  <Select value={chosen} onChange={(event) => setTarget(event.target.value)}>
                    {targets.map((entry) => (
                      <option key={entry} value={entry}>
                        {entry === "." ? t("installed.root") : entry}
                      </option>
                    ))}
                  </Select>
                </label>
                {!here && (
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={dev}
                      onChange={(event) => setDev(event.target.checked)}
                    />
                    {t("page.install.dev")}
                  </label>
                )}
                {admin && Object.keys(data.installScripts).length > 0 && (
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={allow}
                      onChange={(event) => setAllow(event.target.checked)}
                    />
                    {t("page.install.allowScripts")}
                  </label>
                )}
                {here ? (
                  <>
                    <Button
                      // An admin who ticks « allow scripts » may apply it to the version in place: the
                      // script an earlier change blocked is decided again, nothing else changes.
                      disabled={running || (sameVersion && !(admin && allow))}
                      onClick={() => ask("update", data.version)}
                    >
                      {sameVersion && !(admin && allow)
                        ? t("page.install.sameVersion")
                        : t("page.install.update", { where: chosen })}
                    </Button>
                    <Button variant="outline" disabled={running} onClick={() => ask("remove")}>
                      {t("page.install.remove")}
                    </Button>
                  </>
                ) : (
                  <Button disabled={running} onClick={() => ask("add", data.version)}>
                    {t("page.install.add", { where: chosen })}
                  </Button>
                )}
                <p role="status" className="text-sm text-muted-foreground">
                  {running
                    ? t("page.install.running")
                    : change.isError
                      ? `${t("page.install.failed")} ${repositoryRefusal(change.error)}`
                      : change.isSuccess
                        ? change.data.drafts.length === 0
                          ? t("page.install.nothing")
                          : change.data.installed
                            ? t("page.install.done")
                            : t("page.install.doneNotInstalled")
                        : ""}
                </p>
                {change.isSuccess && change.data.drafts[0] && (
                  <Button
                    variant="ghost"
                    disabled={discard.isPending}
                    onClick={() => {
                      const first = change.data.drafts[0];
                      if (!first) return;
                      // The drafts of one change are given up together, the script's decision too.
                      discard.mutate(
                        { projectId, params: { branch, path: first.path } },
                        {
                          onSettled: () => {
                            change.reset();
                            refreshed();
                          },
                        },
                      );
                    }}
                  >
                    {t("page.install.cancel")}
                  </Button>
                )}
              </>
            )}
          </footer>
        </>
      )}
    </div>
  );
}
