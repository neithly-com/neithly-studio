import { Link } from "@tanstack/react-router";
import { Layers, Lock, Settings } from "lucide-react";
import { useTranslation } from "react-i18next";

import type { Application, Environment, Project } from "#src/api/generated/api.schemas";
import { useDeploying, useFailedDeploy } from "#src/components/environment-outage";
import { FailureCount, overallOf } from "#src/components/environment-switch";
import { OUTAGE_TAG_ICONS, toneOf } from "#src/components/outage-tag";
import { deployFailedLook, type Health, isUp } from "#src/components/project-matrix-cell";
import { StateDisc } from "#src/components/sidebar-place";
import { Tag } from "#src/components/ui/tag";
import { Tooltip } from "#src/components/ui/tooltip";
import { FAMILY_LABELS } from "#src/lib/application-family";
import { outageKindOf, outageOf, outageWord } from "#src/lib/environment";
import {
  applicationLink,
  type EnvironmentPlace,
  environmentSettingsLink,
  overviewLink,
  placeOf,
} from "#src/lib/links";
import { failuresOf } from "#src/lib/runs/calls";
import { PLACE_ICON } from "#src/lib/ui/appearance";
import { cn } from "#src/lib/utils";

export function ApplicationHead({
  application,
  framework,
  home,
}: {
  application: Application;
  /** What its code says it is made with: « NestJS », « FastAPI »… */
  framework: string | undefined;
  /** The place its settings open in: its tab of settings, from the gear. */
  home: EnvironmentPlace | undefined;
}) {
  const { t } = useTranslation("projects");
  const kind = FAMILY_LABELS[application.type];
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <span className="font-medium">{application.name}</span>
        {home && (
          <Link
            {...applicationLink(home, application.slug)}
            search={{ tab: "settings" }}
            aria-label={t("matrix.settingsOf", { name: application.name })}
            title={t("matrix.settingsOf", { name: application.name })}
            className="hit-area ml-auto text-muted-foreground hover:text-foreground [&_svg]:size-3.5"
          >
            <Settings aria-hidden />
          </Link>
        )}
      </div>
      <span className="text-xs text-muted-foreground">
        {framework === undefined ? kind : `${kind} (${framework})`}
      </span>
      <span className="font-mono text-xs text-muted-foreground">apps/{application.slug}</span>
    </div>
  );
}

export function EnvironmentHead({
  project,
  environment,
  health,
}: {
  project: Project;
  environment: Environment;
  health: Health;
}) {
  const { t } = useTranslation(["projects", "common"]);
  const place = placeOf(project, environment);
  const deploying = useDeploying(
    project.id,
    environment,
    !health.failed && outageOf(health.data, false) !== undefined,
  );
  const failedDeploy = useFailedDeploy(project.id, environment);
  const overall = overallOf(health.data, health.failed, deploying);
  // An environment that answers with the code before a failed deploy is not « Responding ».
  const look =
    failedDeploy?.runs != null && !deploying && isUp(overall) ? deployFailedLook(overall) : overall;
  const found = health.failed ? undefined : outageOf(health.data, deploying);
  const webOnly = found?.kind === "none" && (health.data?.applications.length ?? 0) > 0;
  const outage = webOnly ? undefined : found;
  const EnvironmentIcon = environment.icon ? PLACE_ICON[environment.icon] : Layers;
  const recent =
    !health.failed && health.data?.environment.state === "up"
      ? health.data.environment.recent
      : null;
  const down =
    health.failed || deploying
      ? []
      : (health.data?.applications.flatMap(({ applicationId, state }) =>
          state === "up" ? [] : [{ applicationId, state }],
        ) ?? []);
  const first = down[0];
  const firstName = first
    ? project.applications.find((application) => application.id === first.applicationId)?.name
    : undefined;
  const detail = `${look.words}${
    first && down.length < (health.data?.applications.length ?? 0) && firstName
      ? ` · ${t("common:labelled", { label: firstName, text: outageWord(outageKindOf(first.state)).toLowerCase() })}`
      : ""
  }`;
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <span aria-hidden className="relative flex shrink-0">
          <EnvironmentIcon className={cn("size-3.5", look.tone)} />
          <StateDisc disc={look.disc} className="-right-0.5 -bottom-0.5 size-2" />
        </span>
        <Link
          {...overviewLink(place)}
          className="hit-area font-medium underline-offset-4 hover:underline"
        >
          {environment.name}
        </Link>
        {environment.protected && (
          <Lock
            aria-label={t("matrix.protected")}
            role="img"
            className="size-3 shrink-0 text-muted-foreground"
          />
        )}
        {/* The state in a badge beside the name, as short as a status; the sentence, and the first
            application that does not answer, in its tooltip (feedback VP-1). */}
        <Tooltip content={detail}>
          {/* Short of room, it gives way before the name and the gear. Its text clamps to one line
              and breaks anywhere instead of `truncate`: a text that cannot wrap would widen the
              column (its minimum width) and scroll the table (#2196). */}
          <Tag
            tone={toneOf(look)}
            icon={outage && OUTAGE_TAG_ICONS[outage.kind]}
            clamp
            className="min-w-0"
          >
            {look.short}
            {detail !== look.short && <span className="sr-only">{` : ${detail}`}</span>}
          </Tag>
        </Tooltip>
        {recent && failuresOf(recent) > 0 && (
          <FailureCount failed={failuresOf(recent)} hours={recent.hours} />
        )}
        <Link
          {...environmentSettingsLink(place)}
          aria-label={t("matrix.settingsOf", { name: environment.name })}
          title={t("matrix.settingsOf", { name: environment.name })}
          className="hit-area ml-auto shrink-0 text-muted-foreground hover:text-foreground [&_svg]:size-3.5"
        >
          <Settings aria-hidden />
        </Link>
      </div>
      {environment.branch !== null && (
        <Tooltip content={t("matrix.branchOf")}>
          <p className="font-mono text-xs text-muted-foreground">{environment.branch}</p>
        </Tooltip>
      )}
    </div>
  );
}
