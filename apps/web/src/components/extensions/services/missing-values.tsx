import { useQueries } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Trans, useTranslation } from "react-i18next";

import { getReadEnvironmentVariablesQueryOptions } from "#src/api/generated/api";
import type { Project } from "#src/api/generated/api.schemas";
import { textLink } from "#src/components/ui/text-link";
import { listOf } from "#src/lib/format";
import { environmentSettingsLink, overviewLink } from "#src/lib/links";
import { useCanWrite } from "#src/lib/rights";

/**
 * The variables of who answers a service that an environment has no value for (#2018): their names,
 * never a value. An environment that cannot tell says nothing here: its own page says why.
 */
export function MissingValues({
  project,
  variables,
}: {
  project: Project;
  variables: readonly string[];
}) {
  const { t } = useTranslation("extensions");
  const canWrite = useCanWrite();
  // The server does not reach Local when the browser reads it.
  const environments = project.environments.filter((environment) => !environment.readByBrowser);
  const reads = useQueries({
    queries: environments.map((environment) =>
      getReadEnvironmentVariablesQueryOptions(project.id, environment.id, {
        query: { enabled: variables.length > 0, retry: false, staleTime: 60_000 },
      }),
    ),
  });
  return environments.map((environment, index) => {
    const lacking = new Set(
      (reads[index]?.data?.applications ?? []).flatMap((application) =>
        application.state === "checked" ? application.missing : [],
      ),
    );
    const names = variables.filter((name) => lacking.has(name));
    if (names.length === 0) return null;
    const place = { project: project.slug, environment: environment.slug };
    // The tool holds the values of Dev only (ADR 0084): those of the others are where they are hosted.
    const given = environment.deployedByTool && canWrite;
    return (
      <p key={environment.id} className="mt-1 text-xs text-status-waiting">
        <Trans
          t={t}
          i18nKey="services.page.missing"
          values={{ names: listOf(names), environment: environment.name }}
          components={{ names: <span className="font-mono wrap-anywhere" /> }}
        />{" "}
        <Link
          {...(given ? environmentSettingsLink(place) : overviewLink(place))}
          className={textLink}
        >
          {given
            ? t("services.page.give")
            : t("services.page.see", { environment: environment.name })}
        </Link>
      </p>
    );
  });
}
