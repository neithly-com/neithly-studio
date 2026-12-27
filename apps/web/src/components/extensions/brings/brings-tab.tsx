import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { previewProjectExtension } from "#src/api/generated/api";
import type { ExtensionItem, ExtensionPreview, Project } from "#src/api/generated/api.schemas";
import { BringsPane } from "#src/components/extensions/brings/brings-pane";
import { defaultSettings } from "#src/components/extensions/extension-settings";
import { useDraftBranch } from "#src/components/extensions/settings/draft-branch";
import { type Picked, useBringsOf } from "#src/components/extensions/what-it-brings";
import { FoldList } from "#src/components/fold-list";
import { repositoryRefusal } from "#src/components/repository-refusal";
import { useApplicationsRead } from "#src/lib/applications-read";

/** The kinds the list shows, in its order: the files and the packages are for the add window. */
const SHOWN = ["workflows", "events", "routes", "tables", "blocks", "env"];

/**
 * What an extension brings, as a list by kind with the preview of the chosen line beside it
 * (mockups A1 to A3, reduced to what the plan and the reader of workflows give). It is read as the
 * add window reads it, on the working branch of the project, in the applications the extension
 * fits. With no such branch or application, nothing is shown here and the page keeps its summary.
 */
export function BringsTab({ extension, project }: { extension: ExtensionItem; project: Project }) {
  const { t } = useTranslation("extensions");
  const { branch } = useDraftBranch(project, { readsProtected: true });
  const read = useApplicationsRead(project.id);
  const fitting = (read.data?.applications ?? [])
    .filter((app) => {
      const kind = read.data?.kinds[app.id];
      return kind !== undefined && extension.targets.includes(kind);
    })
    .map((app) => app.slug);
  const body = { branch: branch ?? "", apps: fitting, settings: defaultSettings(extension) };
  const preview = useQuery({
    queryKey: ["extension-preview", project.id, extension.id, body],
    queryFn: () => previewProjectExtension(project.id, extension.id, body),
    enabled: branch !== undefined && fitting.length > 0,
    retry: false,
    staleTime: 30_000,
  });
  if (branch === undefined || fitting.length === 0) return null;
  if (preview.data === undefined) {
    return (
      <p role={preview.isError ? "alert" : "status"} className="text-sm text-muted-foreground">
        {preview.isError
          ? t("bringsTab.failed", { branch, reason: repositoryRefusal(preview.error as Error) })
          : t("bringsTab.reading")}
      </p>
    );
  }
  return <BringsView preview={preview.data} branch={branch} apps={fitting} />;
}

/** The line shown before any is chosen: the first of the first kind that has one. */
function firstOf(preview: ExtensionPreview): Picked | undefined {
  const keys: Picked[] = [
    ...preview.workflows.map((each) => ({
      group: "workflows",
      key: `${each.extension ?? ""}/${each.file}`,
    })),
    ...preview.events.map((each) => ({
      group: "events",
      key: `${each.extension ?? ""}/${each.file}`,
    })),
    ...preview.routes.map((each) => ({ group: "routes", key: `${each.method} ${each.path}` })),
    ...preview.tables.map((name) => ({ group: "tables", key: name })),
    ...preview.blocks.map((each) => ({ group: "blocks", key: each.name })),
    ...preview.env.map((each) => ({ group: "env", key: each.name })),
  ];
  return keys[0];
}

/** The list by kind and the pane of the chosen line, from a preview read. */
export function BringsView({
  preview,
  branch,
  apps,
}: {
  preview: ExtensionPreview;
  branch: string;
  apps: string[];
}) {
  const { t } = useTranslation("extensions");
  const [picked, setPicked] = useState<Picked>();
  const current = picked ?? firstOf(preview);
  const kindsOf = useBringsOf(undefined, { value: current, onPick: setPicked });
  const groups = kindsOf(preview).filter((group) => SHOWN.includes(group.id));
  if (current === undefined) return null;
  return (
    <div className="flex flex-col gap-2">
      <div className="grid items-start gap-4 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <nav aria-label={t("bringsTab.listLabel")}>
          <FoldList groups={groups} />
        </nav>
        <div className="min-w-0 rounded-lg border p-4">
          <BringsPane preview={preview} pick={current} />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        {t("bringsTab.readOn", { branch, apps: apps.join(", ") })}
      </p>
    </div>
  );
}
