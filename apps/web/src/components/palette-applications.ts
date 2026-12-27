import { useNavigate } from "@tanstack/react-router";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";

import type { Project } from "#src/api/generated/api.schemas";
import { FAMILY_LABELS, openApplicationsOf } from "#src/lib/application-family";
import { applicationLink, type EnvironmentSlugs, placeOf } from "#src/lib/links";

export interface Item {
  value: string;
  label: string;
  /** What it is, at the right: « Environnement », « Action ». */
  hint: string;
  run: () => unknown;
  /** Listed only once something is typed: the pages of the environments one is not in. */
  whenTyped?: boolean;
}

/** The environment whose pages a project page lists, until the viewer has worked in another. */
export const DEFAULT_ENVIRONMENT = "dev";

/**
 * The applications of the projects, as « Project › Application » with their kind. Each opens in
 * the environment of its project that the page is in, or last worked in. Many in a project, and in
 * several: the palette lists them only once something is typed.
 */
export function useApplicationItems(
  projects: readonly Project[],
  here: EnvironmentSlugs | undefined,
  lastEnvironments: Record<string, string | undefined>,
): Item[] {
  const { t } = useTranslation("shell");
  const navigate = useNavigate();
  return useMemo(
    () =>
      projects.flatMap((project) => {
        const wanted =
          (here?.project === project.slug ? here.environment : undefined) ??
          lastEnvironments[project.slug] ??
          DEFAULT_ENVIRONMENT;
        const environment =
          project.environments.find((item) => item.slug === wanted) ?? project.environments[0];
        if (!environment) return [];
        const ids = placeOf(project, environment);
        return openApplicationsOf(project.applications).map((application) => ({
          value: `application:${application.id}`,
          label: t("palette.applicationOf", {
            project: project.name,
            application: application.name,
          }),
          hint: t("palette.hints.application", { kind: FAMILY_LABELS[application.type] }),
          run: () => navigate(applicationLink(ids, application.slug)),
        }));
      }),
    [projects, here, lastEnvironments, navigate, t],
  );
}
