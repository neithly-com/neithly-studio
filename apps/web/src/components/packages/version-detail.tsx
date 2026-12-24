import { ExternalLink } from "lucide-react";
import { useTranslation } from "react-i18next";

import { useReadPackage } from "#src/api/generated/api";
import { safeLink } from "#src/components/detail-layout";
import { githubRepository } from "#src/components/readme";
import { Fact } from "#src/components/ui/fact";

type Entries = Record<string, string>;

export type DependencyChange =
  | { kind: "added"; name: string; to: string }
  | { kind: "removed"; name: string; from: string }
  | { kind: "changed"; name: string; from: string; to: string };

/** What a version adds, drops or moves among its dependencies, against another one. */
export function dependencyChanges(from: Entries, to: Entries): DependencyChange[] {
  const names = [...new Set([...Object.keys(from), ...Object.keys(to)])].sort();
  return names.flatMap((name): DependencyChange[] => {
    const before = from[name];
    const after = to[name];
    if (before === after) return [];
    if (before === undefined) return [{ kind: "added", name, to: after! }];
    if (after === undefined) return [{ kind: "removed", name, from: before }];
    return [{ kind: "changed", name, from: before, to: after! }];
  });
}

/**
 * The row of a version, opened: what it asks of the project (dependencies compared with the
 * version installed), the script it runs at install, its deprecation, and where its notes are.
 * npm sends no release notes, so the notes are a link to the releases of its repository. It reads
 * the version only once opened, with the same route as the page of the package.
 */
export function PackageVersionDetail({
  projectId,
  name,
  version,
  installed,
  repository,
}: {
  projectId: string;
  name: string;
  version: string;
  /** The version in use in the project, if the package is. */
  installed: string | undefined;
  /** The repository field of the package. */
  repository: string | null;
}) {
  const { t } = useTranslation("packages");
  const read = useReadPackage(projectId, { name, version });
  const used = useReadPackage(
    projectId,
    { name, version: installed ?? "" },
    { query: { enabled: installed !== undefined && installed !== version } },
  );
  const github = githubRepository(repository);
  const releases = safeLink(
    github ? `https://github.com/${github.owner}/${github.name}/releases` : null,
  );
  if (read.data === undefined) {
    return (
      <p className="text-muted-foreground" role={read.isError ? "alert" : undefined}>
        {read.isError ? t("page.versionDetail.failed") : t("page.versionDetail.reading")}
      </p>
    );
  }
  const data = read.data;
  const scripts = Object.keys(data.installScripts);
  // When the installed version cannot be read, nothing is compared: the row says how many
  // dependencies the version brings, which is true if less precise.
  const changes =
    installed !== undefined && installed !== version && used.data
      ? dependencyChanges(used.data.dependencies, data.dependencies)
      : undefined;
  const count = Object.keys(data.dependencies).length;
  return (
    <div className="flex flex-col gap-3">
      {data.deprecated && (
        <p role="alert" className="text-status-waiting">
          {t("page.versionDetail.deprecated", { message: data.deprecated })}
        </p>
      )}
      <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1.5">
        <Fact term={t("page.versionDetail.dependencies")} stacked>
          {installed === version ? (
            <span>{t("page.versionDetail.installedOne")}</span>
          ) : changes === undefined ? (
            <span>
              {count === 0 ? t("page.noDependencies") : t("page.versionDetail.brings", { count })}
            </span>
          ) : changes.length === 0 ? (
            <span>{t("page.versionDetail.same")}</span>
          ) : (
            changes.map((change) => (
              <span key={change.name} className="font-mono text-xs">
                {change.kind === "added" && t("page.versionDetail.added", change)}
                {change.kind === "removed" && t("page.versionDetail.removed", change)}
                {change.kind === "changed" && t("page.versionDetail.changed", change)}
              </span>
            ))
          )}
        </Fact>
        <Fact term={t("page.versionDetail.script")}>
          {scripts.length === 0
            ? t("page.versionDetail.noScript")
            : t("page.versionDetail.runs", { hooks: scripts.join(", ") })}
        </Fact>
        <Fact term={t("page.versionDetail.notes")}>
          {releases ? (
            <a
              href={releases}
              target="_blank"
              rel="noreferrer noopener"
              className="inline-flex items-center gap-1 text-primary underline-offset-2 hover:underline"
            >
              {t("page.versionDetail.releases")}
              <ExternalLink aria-hidden className="size-3" />
            </a>
          ) : (
            t("page.versionDetail.noNotes")
          )}
        </Fact>
      </dl>
    </div>
  );
}
