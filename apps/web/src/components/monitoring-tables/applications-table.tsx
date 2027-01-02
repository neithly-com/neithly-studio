import { servesAdmin } from "@repo/schemas";
import { Link } from "@tanstack/react-router";
import { Lock } from "lucide-react";
import { useTranslation } from "react-i18next";

import type { Environment, EnvironmentHealth, Project } from "#src/api/generated/api.schemas";
import { ReaderSaidLine } from "#src/components/reader-said-line";
import { lookOf, StateDisc } from "#src/components/sidebar-place";
import { Cell, HeadCell, RowHead } from "#src/components/table/cells";
import { TableFrame } from "#src/components/table/table-frame";
import { sentenceLink, textLink } from "#src/components/ui/text-link";
import { Tooltip } from "#src/components/ui/tooltip";
import { WritersOnly } from "#src/components/writers-only";
import { i18n } from "#src/i18n/i18n";
import { FAMILY_ICONS } from "#src/lib/application-family";
import { awaitsTheTool } from "#src/lib/applications-read";
import { connectedDeployments } from "#src/lib/environment";
import { applicationLink, type EnvironmentPlace, environmentSettingsLink } from "#src/lib/links";
import { PROBLEM } from "#src/lib/runs/runs";
import { cn } from "#src/lib/utils";

/** A column shown where the panel has room for it: under the name of each application elsewhere. */
const WIDE = "hidden @2xl:table-cell";

/** How many processes of an app run, in words. */
function processes(count: number) {
  return count === 0
    ? i18n.t("monitoring:applications.noInstance")
    : i18n.t("monitoring:applications.instances", { count });
}

/**
 * Each application of the project in the environment, a row each: how it answers, at which
 * address, and what its check says beyond that (what it serves, or why it does not answer). On the
 * common table base, inside the card of its panel (`--table-bg`): the name stays in view when it scrolls.
 */
export function ApplicationsTable({
  project,
  environment,
  place,
  health,
  failed,
}: {
  project: Project;
  environment: Environment;
  place: EnvironmentPlace;
  health: EnvironmentHealth;
  /** The last check failed: what it said before is shown, without the figures it gave. */
  failed: boolean;
}) {
  const { t } = useTranslation(["monitoring", "common"]);
  return (
    <div className="px-4 py-3 [--table-bg:var(--card)]">
      <TableFrame label={t("applications.table")} room="content" firstWidth="14rem">
        <thead>
          <tr>
            <HeadCell frozen>{t("applications.application")}</HeadCell>
            {/* Under the name of each application where the panel is narrow. */}
            <HeadCell width="8rem" className={WIDE}>
              {t("common:fields.state")}
            </HeadCell>
            <HeadCell width="14rem" className={WIDE}>
              {t("common:fields.address")}
            </HeadCell>
            <HeadCell width="12rem">{t("common:fields.detail")}</HeadCell>
          </tr>
        </thead>
        <tbody>
          {project.applications.map((application) => {
            const deployment = connectedDeployments(environment).find(
              (candidate) => candidate.applicationId === application.id,
            );
            const state = health.applications.find((item) => item.applicationId === application.id);
            const look = lookOf(deployment !== undefined, state, failed);
            const Icon = FAMILY_ICONS[application.type];
            const awaited = awaitsTheTool(environment, application);
            const address =
              deployment && environment.deployedByTool ? (
                // An address of the server of the tool, which nothing else reaches (ADR 0020).
                <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                  <Lock aria-hidden className="size-3.5 shrink-0" />{" "}
                  {t("applications.fromTheToolOnly")}
                </span>
              ) : deployment ? (
                <code className="font-mono text-xs wrap-anywhere text-muted-foreground">
                  {deployment.url}
                </code>
              ) : awaited !== undefined ? (
                <span className="text-muted-foreground">{awaited}</span>
              ) : (
                <WritersOnly>
                  <Link
                    {...environmentSettingsLink(place)}
                    hash={application.slug}
                    aria-label={t("applications.addAddressOf", { name: application.name })}
                    className={cn("hit-area whitespace-nowrap", sentenceLink)}
                  >
                    {t("applications.addAddress")}
                  </Link>
                </WritersOnly>
              );
            return (
              <tr key={application.id} className="align-baseline">
                <RowHead>
                  <span className="flex min-w-0 items-center gap-2">
                    <span aria-hidden className="relative flex shrink-0">
                      <Icon className={cn("size-4", look.tone)} />
                      <StateDisc disc={look.disc} />
                    </span>
                    {/* Cut in its own box: the target of the link stays whole. */}
                    <Link
                      {...applicationLink(place, application.slug)}
                      title={application.name}
                      className={cn("hit-area flex min-w-0", textLink)}
                    >
                      <span className="truncate">{application.name}</span>
                    </Link>
                  </span>
                  <span className="mt-1 flex flex-col gap-0.5 pl-6 @2xl:hidden">
                    <span className={look.tone}>{look.short}</span>
                    <span>{address}</span>
                  </span>
                </RowHead>
                {/* In the colour of the state, as the icon beside the name (feedback p. 29). */}
                <Cell className={cn(WIDE, "font-medium whitespace-nowrap", look.tone)}>
                  {look.short}
                </Cell>
                <Cell className={WIDE}>{address}</Cell>
                <Cell className="text-muted-foreground">
                  {deployment &&
                    !failed &&
                    state &&
                    (state.state !== "up" ? (
                      <>
                        {PROBLEM[state.state]}
                        {state.message && <ReaderSaidLine message={state.message} />}
                      </>
                    ) : !servesAdmin(application) ? (
                      state.http ? (
                        `HTTP ${state.http.status}`
                      ) : null
                    ) : state.revision === null ? null : (
                      <>
                        {t("applications.revision", { revision: state.revision })}
                        {/* The commit it runs, as git abbreviates it; whole on hover. */}
                        {state.commit !== undefined && (
                          <>
                            {" · commit "}
                            <Tooltip content={state.commit}>
                              <code className="font-mono">{state.commit.slice(0, 7)}</code>
                            </Tooltip>
                          </>
                        )}
                        {/* Revision 12: its processes seen within 30 s, as wf.instances says. */}
                        {state.instances !== undefined && ` · ${processes(state.instances)}`}
                      </>
                    ))}
                </Cell>
              </tr>
            );
          })}
        </tbody>
      </TableFrame>
    </div>
  );
}
