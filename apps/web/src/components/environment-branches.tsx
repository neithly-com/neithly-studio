import { Link } from "@tanstack/react-router";
import { useId } from "react";
import { Trans, useTranslation } from "react-i18next";

import { useReadBranchProtection } from "#src/api/generated/api";
import type { Project, Repository } from "#src/api/generated/api.schemas";
import { Cell, HeadCell, RowHead } from "#src/components/table/cells";
import { TableFrame } from "#src/components/table/table-frame";
import { CutText } from "#src/components/ui/cut-text";
import { textLink } from "#src/components/ui/text-link";
import { WritersOnly } from "#src/components/writers-only";
import { environmentSettingsLink } from "#src/lib/links";
import { cn } from "#src/lib/utils";

/** The environments a promotion moves the branch of (ADR 0029): `dev` to Staging, then to Production. */
const PROMOTED = new Set(["staging", "production"]);

/**
 * The branch of each environment, and whether it is protected: read here, set in the form of the
 * environment (ADR 0020). A branch the repository does not have is said, once its branches are
 * read: with the executor down, nothing is known of them.
 */
export function EnvironmentBranches({
  project,
  repository,
}: {
  project: Project;
  repository: Repository | undefined;
}) {
  const { t } = useTranslation(["repository", "common"]);
  const id = useId();
  if (project.environments.length === 0) return null;
  const branches = repository?.workspace?.branches;
  const names = branches === undefined ? null : new Set(branches.map((branch) => branch.name));
  return (
    <section
      aria-labelledby={`${id}-title`}
      // The ground of the card, for the frozen column, the titles and the fade of the table in it.
      className="flex flex-col gap-2 rounded-xl border bg-card p-4 [--table-bg:var(--card)]"
    >
      <h2 id={`${id}-title`} className="text-base font-semibold">
        {t("branches.ofEnvironments")}
      </h2>
      <TableFrame label={t("branches.ofEnvironments")} room="content" firstWidth="11rem">
        <thead>
          <tr>
            <HeadCell frozen>{t("common:words.environment")}</HeadCell>
            <HeadCell className="min-w-44">{t("common:fields.branch")}</HeadCell>
            <HeadCell className="min-w-52">{t("branches.protected")}</HeadCell>
            <HeadCell>
              <span className="sr-only">{t("branches.setting")}</span>
            </HeadCell>
          </tr>
        </thead>
        <tbody>
          {project.environments.map((environment) => (
            <tr key={environment.id}>
              <RowHead className="align-top">{environment.name}</RowHead>
              <Cell className="align-top">
                {environment.branch === null ? (
                  <span className="text-muted-foreground">—</span>
                ) : (
                  <CutText title={environment.branch} className="block max-w-64 truncate font-mono">
                    {environment.branch}
                  </CutText>
                )}
                {environment.branch !== null &&
                  names !== null &&
                  !names.has(environment.branch) && (
                    <>
                      {/* Blocks apart, and the space a reader of the text still hears between them. */}{" "}
                      <span className="block max-w-64 text-xs text-muted-foreground">
                        {PROMOTED.has(environment.slug)
                          ? t("branches.absentUntilMerge")
                          : t("branches.absent")}
                      </span>
                    </>
                  )}
              </Cell>
              <Cell className="align-top">
                {environment.protected ? t("common:yes") : t("common:no")}
                <ProtectedAtHost
                  project={project}
                  branch={environment.branch}
                  toolProtects={environment.protected}
                  linked={
                    repository?.remote != null &&
                    environment.branch !== null &&
                    names?.has(environment.branch) === true
                  }
                />
              </Cell>
              <Cell className="text-right align-top whitespace-nowrap">
                <WritersOnly>
                  <Link
                    {...environmentSettingsLink({
                      project: project.slug,
                      environment: environment.slug,
                    })}
                    className={cn("hit-area", textLink)}
                  >
                    <Trans
                      t={t}
                      i18nKey="branches.edit"
                      values={{ name: environment.name }}
                      components={{ hidden: <span className="sr-only" /> }}
                    />
                  </Link>
                </WritersOnly>
              </Cell>
            </tr>
          ))}
        </tbody>
      </TableFrame>
      <WritersOnly>
        <p className="text-xs text-muted-foreground">{t("branches.hint")}</p>
      </WritersOnly>
    </section>
  );
}

/**
 * Whether the host of the remote protects the branch of an environment, as its API says (#570,
 * ADR 0057). Only asked with a remote and a branch the repository has (`linked`); a branch the tool protects
 * and the host leaves open is said, since the host is where a push is refused.
 */
function ProtectedAtHost({
  project,
  branch,
  toolProtects,
  linked,
}: {
  project: Project;
  branch: string | null;
  toolProtects: boolean;
  linked: boolean;
}) {
  const { t } = useTranslation(["repository", "common"]);
  const enabled = linked && branch !== null;
  const read = useReadBranchProtection(
    project.id,
    { branch: branch ?? "" },
    { query: { enabled, retry: false, staleTime: 60_000 } },
  );
  if (!enabled || read.isPending) return null;
  const state = read.data?.state;
  if (state === undefined || state === "unknown") {
    return (
      <span className="block text-xs text-muted-foreground">
        {t("branches.hostUnknown")}
        {read.data?.reason !== undefined && <span className="block">{read.data.reason}</span>}
      </span>
    );
  }
  if (state === "unsupported" || state === "no_remote") return null;
  return (
    <span className="block text-xs text-muted-foreground">
      {state === "protected"
        ? t("branches.hostProtected")
        : toolProtects
          ? t("branches.hostOpen")
          : t("branches.hostUnprotected")}
    </span>
  );
}
