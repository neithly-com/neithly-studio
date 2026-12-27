import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { GitBranch } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { addProjectExtension, setProjectServices } from "#src/api/generated/api";
import type {
  AddedExtension,
  ExtensionItem,
  Project,
  ProjectExtensionsExtensionsItem,
} from "#src/api/generated/api.schemas";
import { BringsList } from "#src/components/extensions/extension-brings";
import { targetsText } from "#src/components/extensions/extension-names";
import { defaultSettings, SettingsFields } from "#src/components/extensions/extension-settings";
import { useServerMessages } from "#src/components/extensions/server-messages";
import { ServiceRows } from "#src/components/extensions/services/service-rows";
import {
  type AskedService,
  isAllowed,
  NO_CHOICE,
  servicesSent,
  withSwitch,
} from "#src/components/extensions/services/services-step";
import {
  type Applications,
  ApplicationsSelect,
  Group,
} from "#src/components/extensions/settings/plan-fields";
import { PlanSaid, usePlanPreview } from "#src/components/extensions/settings/plan-preview";
import { chosenOff, useBringsOf } from "#src/components/extensions/what-it-brings";
import { FormError } from "#src/components/form";
import { repositoryRefusal } from "#src/components/repository-refusal";
import { BusyBar } from "#src/components/ui/busy";
import { Button } from "#src/components/ui/button";
import { Field, FieldLabel } from "#src/components/ui/field";
import { projectEditorLink } from "#src/lib/links";
import { useCanWrite } from "#src/lib/rights";

/** What an extension has on a branch, to change: nothing is written before « Apply as drafts ». */
export function BranchSettings({
  extension,
  project,
  branch,
  isProtected,
  installed,
  asks,
  read,
  busy,
  onBusy,
  written,
  onChanged,
  onWritten,
}: {
  extension: ExtensionItem;
  project: Project;
  branch: string;
  isProtected: boolean;
  installed: ProjectExtensionsExtensionsItem;
  asks: AskedService[];
  read: Applications;
  /** Held by the tab, whose branch must not change during a write. */
  busy: boolean;
  onBusy: (busy: boolean) => void;
  written: AddedExtension | undefined;
  /** A new change is a new thing to apply: the last result no longer holds. */
  onChanged: () => void;
  onWritten: (result: AddedExtension) => Promise<void>;
}) {
  const { t } = useTranslation(["extensions", "common"]);
  const canWrite = useCanWrite();
  const { refusal } = useServerMessages();
  const start = {
    apps: installed.apps,
    settings: { ...defaultSettings(extension), ...installed.settings },
  };
  const [apps, setApps] = useState(start.apps);
  const [settings, setSettings] = useState(start.settings);
  const [choice, setChoice] = useState(NO_CHOICE);
  /** The person tried to take it out of an application: said why it stays. */
  const [stays, setStays] = useState(false);
  const [failure, setFailure] = useState<string>();
  // Its files are those of the version this tool has: changing them would update it unasked.
  const older = installed.version !== extension.version;
  const changedSettings = Object.keys(settings).filter(
    (name) => start.settings[name] !== settings[name],
  ).length;
  const changedApps = apps.length === start.apps.length ? 0 : 1;
  const changedServices = asks.filter((asked) => isAllowed(asked, choice) !== asked.allowed).length;
  const disabled = busy || !canWrite || isProtected;
  const chosen = servicesSent(asks, choice);
  const queryClient = useQueryClient();
  // Its files are written again: what that would do is said before, as the window of the add does.
  // Read at once: the lines to switch are those of this plan, as it stands on the branch.
  const plan = usePlanPreview({
    project,
    extension,
    body: { branch, apps, settings, ...chosen },
    enabled: !disabled,
  });
  const planChanged = changedSettings + changedApps > 0 || plan.offChanged;
  const count = changedSettings + changedApps + changedServices + (plan.offChanged ? 1 : 0);
  const kindsOf = useBringsOf();
  // Only the lines that can be switched: the files it writes are said once it applies.
  const switches =
    plan.shown === undefined
      ? []
      : kindsOf(plan.shown, {
          off: plan.choices.off ?? chosenOff(plan.shown.elements),
          tablesLocked: t("settingsTab.tablesLocked"),
          onToggle: (id, on) => {
            const next = new Set(plan.choices.off ?? chosenOff(plan.shown?.elements));
            if (on) next.delete(id);
            else next.add(id);
            plan.choices.onOff(next);
            onChanged();
          },
        }).filter((kind) => kind.items.some((item) => item.toggle !== undefined));
  const ready = planChanged ? plan.ready : count > 0;

  const apply = async () => {
    onBusy(true);
    setFailure(undefined);
    try {
      await onWritten(
        planChanged
          ? await addProjectExtension(project.id, extension.id, plan.body)
          : await setProjectServices(project.id, { branch, ...chosen }),
      );
      // What is written is the new start: the tab is not remounted when only a switch changed.
      plan.reset();
    } catch (error) {
      const reason = refusal(error, extension.name) ?? repositoryRefusal(error);
      setFailure(t("add.failed", { reason }));
      // What it refused may have changed since the preview: read again, it says so where one answers.
      void queryClient.invalidateQueries({ queryKey: ["extension-preview", project.id] });
    } finally {
      onBusy(false);
    }
  };

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (ready && !disabled) void apply();
      }}
    >
      {older && (
        <p className="text-sm">
          {t("settingsTab.installedVersion", {
            installed: installed.version,
            version: extension.version,
          })}
        </p>
      )}
      <Field>
        <FieldLabel>{t("add.apps", { targets: targetsText(extension.targets) })}</FieldLabel>
        <ApplicationsSelect
          extension={extension}
          read={read}
          value={apps}
          disabled={disabled || older}
          onChange={(next) => {
            // An install only adds applications: those that have it stay.
            setStays(start.apps.some((app) => !next.includes(app)));
            setApps([...start.apps, ...next.filter((app) => !start.apps.includes(app))]);
            onChanged();
          }}
        />
        {stays && (
          <p role="status" className="text-xs text-muted-foreground">
            {t("settingsTab.kept")}
          </p>
        )}
      </Field>
      {isProtected && (
        <p className="rounded-lg border px-3 py-2.5 text-sm text-muted-foreground">
          {t("settingsTab.protected", { branch })}
        </p>
      )}
      {extension.planSettings.length > 0 && (
        <Group title={t("add.steps.settings")}>
          <SettingsFields
            framed
            extension={extension}
            settings={settings}
            disabled={disabled || older}
            onChange={(name, next) => {
              setSettings((now) => ({ ...now, [name]: next }));
              onChanged();
            }}
          />
        </Group>
      )}
      {asks.length > 0 && (
        <Group title={t("settingsTab.services")}>
          <ServiceRows
            rows={asks.map((asked) => ({
              ...asked,
              on: isAllowed(asked, choice),
              nobody: t("services.page.nobody"),
            }))}
            onAllow={(row, on) => {
              setChoice(withSwitch(choice, row, on));
              onChanged();
            }}
            disabled={disabled}
          />
        </Group>
      )}
      {!older && switches.length > 0 && (
        <Group title={t("settingsTab.bringsHere")}>
          <BringsList kinds={switches} />
        </Group>
      )}
      {planChanged && !disabled && <PlanSaid plan={plan} extensionName={extension.name} />}
      {count > 0 && !isProtected && written === undefined && (
        <p
          role="status"
          className="rounded-lg border border-status-waiting/60 px-3 py-2.5 text-sm text-muted-foreground"
        >
          {!planChanged || plan.shown === undefined
            ? t("settingsTab.changed", { count })
            : t("settingsTab.pending", { count, files: plan.shown.files.length, branch })}
        </p>
      )}
      {written !== undefined && (
        <p role="status" className="flex flex-wrap items-center gap-3 text-sm">
          {t("settingsTab.done", { branch: written.branch })}
          <Button
            size="sm"
            variant="ghost"
            render={<Link {...projectEditorLink(project.slug, { branch: written.branch })} />}
          >
            <GitBranch aria-hidden />
            {t("add.openBranch")}
          </Button>
        </p>
      )}
      {failure !== undefined && <FormError message={failure} />}
      {busy && <BusyBar />}
      {canWrite && (
        <div className="flex items-center justify-end gap-2">
          <Button
            type="button"
            variant="ghost"
            disabled={busy || count === 0}
            onClick={() => {
              setApps(start.apps);
              setSettings(start.settings);
              setChoice(NO_CHOICE);
              setStays(false);
              plan.reset();
              setFailure(undefined);
            }}
          >
            {t("common:actions.cancel")}
          </Button>
          <Button type="submit" disabled={disabled || !ready}>
            {t("settingsTab.apply")}
          </Button>
        </div>
      )}
    </form>
  );
}
