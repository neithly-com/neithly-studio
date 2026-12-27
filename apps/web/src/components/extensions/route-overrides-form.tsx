import { Dialog } from "@base-ui/react/dialog";
import { useQuery } from "@tanstack/react-query";
import { SlidersHorizontal } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import {
  previewProjectExtensionOverrides,
  setProjectExtensionOverrides,
} from "#src/api/generated/api";
import type {
  AddedExtension,
  ExtensionItem,
  Project,
  ProjectExtensionsExtensionsItem,
} from "#src/api/generated/api.schemas";
import { useAddressChanges } from "#src/components/extensions/address-changes";
import { overrideOf, RouteFields, type Row, rowOf } from "#src/components/extensions/route-fields";
import { useServerMessages } from "#src/components/extensions/server-messages";
import { useSettingsSaid } from "#src/components/extensions/updates/route-access";
import { type FoldItem, FoldList } from "#src/components/fold-list";
import { FormError } from "#src/components/form";
import { repositoryRefusal } from "#src/components/repository-refusal";
import { Button } from "#src/components/ui/button";

/**
 * The routes of a module on a branch, each with what the person changed (ADR 0051): its path, who
 * may call it, its rate limit. Blank, a field keeps what the module says. Saved on a branch of
 * its own, in `neithly-studio.extensions.json` only, so that an update of the module keeps them.
 */
export function RouteOverridesForm({
  extension,
  project,
  branch,
  installed,
  onSaved,
  onBack,
}: {
  extension: ExtensionItem;
  project: Project;
  branch: string;
  installed: ProjectExtensionsExtensionsItem;
  onSaved: (result: AddedExtension) => void;
  onBack: () => void;
}) {
  const { t } = useTranslation(["extensions", "common"]);
  const { refusal } = useServerMessages();
  const keyOf = (route: { method: string; path: string }) => `${route.method} ${route.path}`;
  const [rows, setRows] = useState<Record<string, Row>>(() =>
    Object.fromEntries(
      installed.routes.map((route) => [keyOf(route), rowOf(installed.overrides[keyOf(route)])]),
    ),
  );
  // Saving rewrites the runtime of the project whatever is changed: the addresses that move under
  // its prefix are said before. When the preview cannot be read, a line says so and nothing blocks.
  const moved = useQuery({
    queryKey: ["extension-overrides-preview", project.id, extension.id, branch],
    queryFn: () =>
      previewProjectExtensionOverrides(project.id, extension.id, {
        branch,
        overrides: installed.overrides,
      }),
    retry: false,
  });
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string>();
  /** The route whose fields show, one at a time. */
  const [open, setOpen] = useState<string>();
  const addressesOf = useAddressChanges("routes");
  const said = useSettingsSaid();

  const save = async () => {
    setBusy(true);
    setFailure(undefined);
    try {
      const overrides = Object.fromEntries(
        Object.entries(rows)
          .map(([key, row]) => [key, overrideOf(row)] as const)
          .filter(([, override]) => Object.keys(override).length > 0),
      );
      onSaved(await setProjectExtensionOverrides(project.id, extension.id, { branch, overrides }));
    } catch (error) {
      const reason = refusal(error, extension.name) ?? repositoryRefusal(error as Error);
      setFailure(t("routes.failed", { reason }));
    } finally {
      setBusy(false);
    }
  };

  const lineOf = (route: { method: string; path: string }): FoldItem => {
    const key = keyOf(route);
    const row = rows[key]!;
    const { path, access, rateLimit } = overrideOf(row);
    const written = moved.data?.written?.[key];
    const limit = rateLimit === undefined ? (written?.rateLimit ?? undefined) : rateLimit;
    const who = access ?? written?.access ?? undefined;
    const settings = [
      who === undefined ? t("routes.unread") : said({ access: who }),
      ...(limit === undefined ? [] : [said({ rateLimit: limit })]),
      ...(path === undefined ? [] : [t("routes.answersAt", { path })]),
    ].join(", ");
    const isOpen = open === key;
    return {
      key,
      method: route.method,
      name: route.path,
      code: true,
      note: <span className="block first-letter:uppercase">{settings}</span>,
      ...(Object.keys(overrideOf(row)).length === 0 ? {} : { tag: t("routes.changed") }),
      end: (name) => (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          id={`${name}-edit`}
          aria-labelledby={`${name} ${name}-edit`}
          aria-expanded={isOpen}
          onClick={() => setOpen(isOpen ? undefined : key)}
        >
          {t(isOpen ? "routes.fold" : "routes.edit")}
        </Button>
      ),
      ...(isOpen
        ? {
            below: (
              <RouteFields
                route={route}
                row={row}
                disabled={busy}
                onChange={(next) => setRows((now) => ({ ...now, [key]: next }))}
              />
            ),
          }
        : {}),
    };
  };

  return (
    <form
      className="flex min-h-0 flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <p className="text-sm text-muted-foreground">{t("routes.hint")}</p>
      <div className="-m-1 flex min-h-0 flex-col gap-2 overflow-y-auto p-1">
        <FoldList
          groups={[
            {
              id: "routes",
              label: t("routes.group", { name: extension.name }),
              icon: SlidersHorizontal,
              color: "violet",
              items: installed.routes.map(lineOf),
            },
            ...(moved.data === undefined ? [] : [addressesOf(moved.data)]),
          ]}
        />
        {moved.isError && (
          <p className="text-xs text-muted-foreground">{t("add.addressChanges.unchecked")}</p>
        )}
      </div>
      {failure !== undefined && <FormError message={failure} />}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="ghost" disabled={busy} onClick={onBack}>
          {t("remove.back")}
        </Button>
        <Dialog.Close render={<Button variant="ghost" />} disabled={busy}>
          {t("common:actions.cancel")}
        </Dialog.Close>
        <Button type="submit" disabled={busy}>
          {busy ? t("routes.busy") : t("routes.confirm")}
        </Button>
      </div>
    </form>
  );
}
