import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { useListProjectExtensions, useListProjectServices } from "#src/api/generated/api";
import type { AddedExtension, ExtensionItem, Project } from "#src/api/generated/api.schemas";
import { BranchSelect } from "#src/components/branch-select";
import { useExtensionsWritten } from "#src/components/extensions/services/written-drafts";
import { BranchSettings } from "#src/components/extensions/settings/branch-settings";
import { NoDraftBranch, useDraftBranch } from "#src/components/extensions/settings/draft-branch";
import { LoadError } from "#src/components/load-state";
import { Field, FieldLabel } from "#src/components/ui/field";
import { useApplicationsRead } from "#src/lib/applications-read";

const TAG =
  "rounded-full border border-status-completed/60 px-2 font-sans text-xs leading-5 text-status-completed";

/**
 * The tab « Réglages » of an installed extension (mockups R1 to R3): the applications, the settings
 * and the services (ADR 0104) it has on a branch, read from that branch, changed and applied as
 * drafts like any other change of an extension. A protected branch is read here and never written:
 * its settings change on another branch (the API refuses them there too).
 */
export function ExtensionSettingsTab({
  extension,
  project,
}: {
  extension: ExtensionItem;
  project: Project;
}) {
  const { t } = useTranslation("extensions");
  const id = useId();
  const { repository, names, branch, isProtected, field } = useDraftBranch(project, {
    readsProtected: true,
  });
  const [busy, setBusy] = useState(false);
  const [written, setWritten] = useState<AddedExtension>();
  const onWritten = useExtensionsWritten(project);
  const read = useApplicationsRead(project.id);
  const asked = { query: { enabled: branch !== undefined, retry: false } };
  const there = useListProjectExtensions(project.id, { branch: branch ?? "" }, asked);
  const services = useListProjectServices(project.id, { branch: branch ?? "" }, asked);
  if (branch === undefined) return <NoDraftBranch repository={repository} names={names} />;

  const installed = there.data?.extensions.find((each) => each.slug === extension.id);
  const asks = (services.data?.services ?? []).flatMap(
    ({ service, brought, who, options, askedBy }) =>
      askedBy
        .filter((by) => by.key === extension.id)
        .map(({ key, name, allowed, unanswered }) => ({
          extension: key,
          extensionName: name,
          service,
          brought,
          who,
          options,
          allowed,
          unanswered,
        })),
  );
  return (
    <div className="flex max-w-3xl flex-col gap-4">
      {installed !== undefined && (
        <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <span className={TAG}>{t("settingsTab.installedOn", { branch })}</span>
          {t("settingsTab.read", { version: installed.version })}
        </p>
      )}
      <Field>
        <FieldLabel htmlFor={`${id}-branch`}>{t("add.branch")}</FieldLabel>
        <BranchSelect
          {...field}
          id={`${id}-branch`}
          value={branch}
          disabled={busy}
          badge={
            isProtected(branch) ? (
              <span className={TAG}>{t("settingsTab.protectedTag")}</span>
            ) : undefined
          }
          onValueChange={(next) => {
            field.onValueChange(next);
            setWritten(undefined);
          }}
        />
      </Field>
      {read.data !== undefined && there.data !== undefined && services.isFetched ? (
        installed === undefined ? (
          <p className="text-sm text-muted-foreground">
            {t("settingsTab.notThere", { name: extension.name, branch })}
          </p>
        ) : (
          <BranchSettings
            // What the branch says is where the form starts from, again once it is written.
            key={JSON.stringify([branch, installed])}
            extension={extension}
            project={project}
            branch={branch}
            isProtected={isProtected(branch)}
            installed={installed}
            asks={asks}
            read={read.data}
            busy={busy}
            onBusy={setBusy}
            written={written}
            onChanged={() => setWritten(undefined)}
            onWritten={async (result) => {
              setWritten(result);
              await onWritten(result);
            }}
          />
        )
      ) : [read, there].some((query) => query.data === undefined && query.isError) ? (
        <LoadError onRetry={() => [read, there].forEach((query) => void query.refetch())}>
          {t("settingsTab.unread")}
        </LoadError>
      ) : (
        <p role="status" className="text-sm text-muted-foreground">
          {t("add.reading")}
        </p>
      )}
      {installed !== undefined && services.data === undefined && services.isError && (
        <LoadError onRetry={() => void services.refetch()}>{t("services.page.failed")}</LoadError>
      )}
    </div>
  );
}
