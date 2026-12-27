import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useDeferredValue, useState } from "react";
import { useTranslation } from "react-i18next";

import { previewProjectExtension } from "#src/api/generated/api";
import type { ExtensionItem, Project } from "#src/api/generated/api.schemas";
import { useAddressChanges } from "#src/components/extensions/address-changes";
import { DependencySet } from "#src/components/extensions/dependency-set";
import { useServerMessages } from "#src/components/extensions/server-messages";
import {
  canWritePlan,
  PlanConflicts,
  PlanProblems,
  PlanWarnings,
} from "#src/components/extensions/settings/plan-notices";
import { SettingsLoss } from "#src/components/extensions/updates/gone-names";
import { useRouteChoice } from "#src/components/extensions/updates/route-access";
import { useBringsOf } from "#src/components/extensions/what-it-brings";
import { type FoldItem, FoldList, linesOf } from "#src/components/fold-list";
import { repositoryRefusal } from "#src/components/repository-refusal";

/** A line that waits for a choice. */
const isToChoose = (item: FoldItem) => item.end !== undefined;

type Body = Parameters<typeof previewProjectExtension>[2];

/** What a change of an extension would write, read again as the change does, and what it asks. */
export function usePlanPreview({
  project,
  extension,
  body: changed,
  enabled,
}: {
  project: Project;
  extension: ExtensionItem;
  body: Body;
  enabled: boolean;
}) {
  const [use, setUse] = useState<Record<string, string>>({});
  const [allowDeclared, setAllowDeclared] = useState(false);
  const [stay, setStay] = useState(false);
  const body = {
    ...changed,
    ...(Object.keys(use).length > 0 ? { use } : {}),
    ...(allowDeclared ? { allowDeclared } : {}),
  };
  const asked = useDeferredValue(body);
  const query = useQuery({
    queryKey: ["extension-preview", project.id, extension.id, asked],
    queryFn: () => previewProjectExtension(project.id, extension.id, asked),
    enabled,
    retry: false,
    staleTime: 30_000,
    placeholderData: keepPreviousData,
  });
  const shown = enabled ? query.data : undefined;
  const routes = useRouteChoice(shown);
  return {
    body: { ...body, ...routes.sent },
    routes,
    shown,
    error: query.isError ? query.error : undefined,
    // The plan shown must be that of what is sent, not the one before it.
    ready:
      shown !== undefined &&
      canWritePlan(shown, stay) &&
      !query.isFetching &&
      JSON.stringify(asked) === JSON.stringify(body),
    choices: {
      use,
      onUse: setUse,
      allowDeclared,
      onAllowDeclared: setAllowDeclared,
      stay,
      onStay: setStay,
    },
    reset: () => {
      setUse({});
      setAllowDeclared(false);
      setStay(false);
      routes.reset();
    },
  };
}

/** What the plan needs, what stops it and what to know of it, said before it is written. */
export function PlanSaid({
  plan: { shown, error, choices, routes },
  extensionName,
}: {
  plan: ReturnType<typeof usePlanPreview>;
  extensionName: string;
}) {
  const { t } = useTranslation("extensions");
  const { refusal } = useServerMessages();
  const kindsOf = useBringsOf(routes.choice);
  const addressesOf = useAddressChanges("settings");
  if (shown === undefined) {
    if (error === undefined) return null;
    return (
      <p role="alert" className="text-sm text-muted-foreground">
        {t("add.previewFailed", {
          reason: refusal(error, extensionName) ?? repositoryRefusal(error),
        })}
      </p>
    );
  }
  // The files and the rest are counted below: a workflow says here what starts it, and a route that
  // comes closed who may call it.
  const brought = kindsOf({
    ...shown,
    workflows: shown.workflows.filter((each) => each.added),
  })
    .map((kind) =>
      kind.id === "routes" ? { ...kind, items: kind.items.filter(isToChoose) } : kind,
    )
    .filter((kind) => ["workflows", "routes"].includes(kind.id) && kind.items.length > 0);
  const toRead = [...brought, addressesOf(shown)];
  return (
    <div className="flex flex-col gap-2 text-sm empty:hidden">
      <SettingsLoss updates={shown.updates} />
      {/* Beside a reason to stop, it would speak of an update refused. */}
      {(shown.problems.length === 0 || shown.declaredConflicts.length > 0) && (
        <DependencySet preview={shown} {...choices} />
      )}
      <PlanProblems preview={shown} extensionName={extensionName} />
      <PlanConflicts preview={shown} />
      {linesOf(toRead) > 0 && <FoldList groups={toRead} />}
      <PlanWarnings preview={shown} extensionName={extensionName} />
    </div>
  );
}
