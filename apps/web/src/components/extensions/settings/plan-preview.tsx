import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useDeferredValue, useState } from "react";
import { useTranslation } from "react-i18next";

import { previewProjectExtension } from "#src/api/generated/api";
import type { ExtensionItem, Project } from "#src/api/generated/api.schemas";
import { AddressChanges } from "#src/components/extensions/address-changes";
import { DependencySet } from "#src/components/extensions/dependency-set";
import { BringsList } from "#src/components/extensions/extension-brings";
import { useServerMessages } from "#src/components/extensions/server-messages";
import {
  canWritePlan,
  PlanConflicts,
  PlanProblems,
  PlanWarnings,
} from "#src/components/extensions/settings/plan-notices";
import { DroppedRoutes, useDroppedRoutes } from "#src/components/extensions/updates/dropped-routes";
import { SettingsLoss } from "#src/components/extensions/updates/gone-names";
import { chosenOff, useBringsOf } from "#src/components/extensions/what-it-brings";
import { repositoryRefusal } from "#src/components/repository-refusal";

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
  /** The elements turned off, once the person chose: until then, those the branch already has off. */
  const [off, setOff] = useState<ReadonlySet<string>>();
  // What the branch has off, read before any choice: the baseline that a change is counted from.
  const [first, setFirst] = useState<ReadonlySet<string>>();
  const body = {
    ...changed,
    ...(Object.keys(use).length > 0 ? { use } : {}),
    ...(allowDeclared ? { allowDeclared } : {}),
    ...(off === undefined ? {} : { off: [...off].sort() }),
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
  const dropped = useDroppedRoutes(shown);
  if (first === undefined && off === undefined && shown?.elements !== undefined) {
    setFirst(chosenOff(shown.elements));
  }
  const offChanged =
    off !== undefined &&
    first !== undefined &&
    (off.size !== first.size || [...off].some((id) => !first.has(id)));
  return {
    body: { ...body, ...dropped.sent },
    dropped,
    shown,
    offChanged,
    error: query.isError ? query.error : undefined,
    // The plan shown must be that of what is sent, not the one before it.
    ready:
      shown !== undefined &&
      canWritePlan(shown, stay) &&
      dropped.ready &&
      !query.isFetching &&
      JSON.stringify(asked) === JSON.stringify(body),
    choices: {
      use,
      onUse: setUse,
      allowDeclared,
      onAllowDeclared: setAllowDeclared,
      stay,
      onStay: setStay,
      off,
      onOff: setOff,
    },
    reset: () => {
      setUse({});
      setAllowDeclared(false);
      setStay(false);
      dropped.reset();
      setOff(undefined);
      setFirst(undefined);
    },
  };
}

/** What the plan needs, what stops it and what to know of it, said before it is written. */
export function PlanSaid({
  plan: { shown, error, choices, dropped },
  extensionName,
}: {
  plan: ReturnType<typeof usePlanPreview>;
  extensionName: string;
}) {
  const { t } = useTranslation("extensions");
  const { refusal } = useServerMessages();
  const kindsOf = useBringsOf();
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
  // The files and the rest are counted below: a workflow says here what starts it.
  const startsAdded = kindsOf({
    ...shown,
    workflows: shown.workflows.filter((each) => each.added),
  }).filter((kind) => kind.id === "workflows" && kind.items.length > 0);
  return (
    <div className="flex flex-col gap-2 text-sm empty:hidden">
      <SettingsLoss updates={shown.updates} />
      {/* Beside a reason to stop, it would speak of an update refused. */}
      {(shown.problems.length === 0 || shown.declaredConflicts.length > 0) && (
        <DependencySet preview={shown} {...choices} />
      )}
      <DroppedRoutes preview={shown} {...dropped} />
      <PlanProblems preview={shown} extensionName={extensionName} />
      <PlanConflicts preview={shown} />
      {startsAdded.length > 0 && <BringsList kinds={startsAdded} />}
      <AddressChanges changes={shown.addressChanges} prefix={shown.globalPrefix} cause="settings" />
      <PlanWarnings preview={shown} extensionName={extensionName} />
    </div>
  );
}
