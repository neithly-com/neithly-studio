import { useTranslation } from "react-i18next";

import type { Project } from "#src/api/generated/api.schemas";
import { useEnvironmentReadings } from "#src/components/runs-left";
import { listOf } from "#src/lib/format";
import { retiringOf, runsLeftOf } from "#src/lib/runs/retiring";

/** The version of a workflow whose unfinished runs a problem puts at risk. */
export interface Risk {
  slug: string;
  version: number;
}

/** The risk a problem names, for those that name one (a column an old version still uses). */
export function riskOf(problem: {
  key?: string | undefined;
  values?: Record<string, unknown> | undefined;
}): Risk | undefined {
  if (problem.key !== "problem.columnGone") return undefined;
  const { name, version } = problem.values ?? {};
  return typeof name === "string" && Number.isFinite(Number(version))
    ? { slug: name, version: Number(version) }
    : undefined;
}

/**
 * How many unfinished runs use the version, said under the text of the problem: a number only when
 * the environments said it, « none » only once every environment where the version runs has
 * answered, else nothing (the text already says the runs would be stuck).
 */
export function RunsAtRisk({
  projectId,
  environments,
  risk,
}: {
  projectId: string;
  environments: Project["environments"];
  risk: Risk;
}) {
  const { t } = useTranslation("editor");
  const readings = useEnvironmentReadings(projectId, environments, true);
  const retiring = retiringOf(risk.slug, risk.version, readings);
  if (retiring.kind === "retirable") {
    return <span>{t("parts.columnGoneNone", { version: risk.version })}</span>;
  }
  if (retiring.kind !== "draining") return null;
  const runs = listOf(
    runsLeftOf(risk.slug, risk.version, readings).map(({ name, unfinished }) =>
      t("breaking.runsOf", { count: unfinished, name }),
    ),
  );
  return <span>{t("parts.columnGoneRuns", { runs })}</span>;
}
