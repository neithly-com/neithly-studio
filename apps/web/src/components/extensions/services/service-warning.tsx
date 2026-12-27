import { useQueries } from "@tanstack/react-query";
import { Trans, useTranslation } from "react-i18next";

import { getReadEnvironmentVariablesQueryOptions } from "#src/api/generated/api";
import type { Project } from "#src/api/generated/api.schemas";
import type { AskedService } from "#src/components/extensions/services/service-rows";
import { useServiceWords } from "#src/components/extensions/services/service-words";
import { WarningIcon } from "#src/components/ui/warning-icon";
import { listOf } from "#src/lib/format";
import { environmentSettingsLink, overviewLink } from "#src/lib/links";
import { useCanWrite } from "#src/lib/rights";

type Answered = Pick<AskedService, "service" | "brought" | "who">;

/**
 * What fails in the applications `lacking`, where no one answers: undefined when all is well.
 * `choose` is where the person says who does, for one who may.
 */
export function useUnanswered() {
  const { t } = useTranslation("extensions");
  const wordsOf = useServiceWords();
  return (
    service: Answered,
    lacking: readonly string[],
    choose?: "services.choose" | "services.chooseInProject",
  ) => {
    if (lacking.length === 0) return undefined;
    if (service.who !== null) {
      return t("services.elsewhere", { name: service.who.name, apps: listOf([...lacking]) });
    }
    const nobody = t("services.nobody", { service: wordsOf(service).name });
    return choose ? `${nobody} ${t(choose)}` : nobody;
  };
}

/**
 * The variables of who answers a service that an environment has no value for (#2018): their names,
 * never a value. An environment that cannot tell says nothing here: its own page says why.
 */
function useMissingValues(project: Project, variables: readonly string[]) {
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
  return environments.flatMap((environment, index) => {
    const lacking = new Set(
      (reads[index]?.data?.applications ?? []).flatMap((application) =>
        application.state === "checked" ? application.missing : [],
      ),
    );
    const names = variables.filter((name) => lacking.has(name));
    if (names.length === 0) return [];
    const place = { project: project.slug, environment: environment.slug };
    // The tool holds the values of Dev only (ADR 0084): those of the others are where they are hosted.
    const isGiven = environment.deployedByTool && canWrite;
    const link = isGiven ? environmentSettingsLink(place) : overviewLink(place);
    return [{ names, environment: environment.name, isGiven, link }];
  });
}

/**
 * The icon beside who answers a service of a project: no one does where it is asked for, or an
 * environment lacks a value. Pressed, it goes to the first environment that lacks one.
 */
export function ServiceWarning({
  project,
  service,
  lacking,
  variables,
}: {
  project: Project;
  service: Answered;
  /** The applications of the extensions that may use it, where no one answers. */
  lacking: readonly string[];
  variables: readonly string[];
}) {
  const { t } = useTranslation("extensions");
  const wordsOf = useServiceWords();
  const missing = useMissingValues(project, variables);
  const canWrite = useCanWrite();
  const unanswered = useUnanswered()(service, lacking, canWrite ? "services.choose" : undefined);
  const [first] = missing;
  if (unanswered === undefined && first === undefined) return null;
  const said = missing.map(({ names, environment }) => {
    const [key, given] = wordsOf(service).noValue;
    return { key, values: { ...given, count: names.length, names: listOf(names), environment } };
  });
  const press =
    first === undefined
      ? undefined
      : first.isGiven && missing.length === 1
        ? t("services.page.give", { count: first.names.length })
        : t("services.page.see", { environment: first.environment });
  const plain = said.map(({ key, values }) => t(key, values).replaceAll(/<\/?names>/g, ""));
  return (
    <WarningIcon
      label={[unanswered, ...plain, press].filter((text) => text !== undefined).join(" ")}
      link={first?.link}
    >
      <span className="flex flex-col gap-1">
        {unanswered !== undefined && <span>{unanswered}</span>}
        {said.map(({ key, values }) => (
          <span key={values.environment}>
            <Trans
              t={t}
              i18nKey={key}
              values={values}
              components={{ names: <span className="font-mono wrap-anywhere" /> }}
            />
          </span>
        ))}
        {press !== undefined && <span>{press}</span>}
      </span>
    </WarningIcon>
  );
}
