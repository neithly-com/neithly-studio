import { Dialog } from "@base-ui/react/dialog";
import { Clock, FileCode, Globe, ListTree, type LucideIcon, Workflow, Zap } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { type FoldGroup, FoldList } from "#src/components/fold-list";
import { Button } from "#src/components/ui/button";
import { DialogActions, DialogShell } from "#src/components/ui/dialog";
import { IconButton } from "#src/components/ui/icon-button";

/** What the tool says of a place that asks for a permission, in the order the groups are drawn. */
export interface Use {
  kind: "route" | "workflow" | "event" | "schedule" | "code";
  path: string;
  line?: number;
  /** The path of a route, the slug of a workflow, the name of an event: what tells two places apart. */
  label?: string;
  method?: string;
}

const KINDS: { kind: Use["kind"]; icon: LucideIcon; color: FoldGroup["color"] }[] = [
  { kind: "route", icon: Globe, color: "blue" },
  { kind: "workflow", icon: Workflow, color: "violet" },
  { kind: "event", icon: Zap, color: "amber" },
  { kind: "schedule", icon: Clock, color: "orange" },
  { kind: "code", icon: FileCode, color: "slate" },
];

/** `apps/api/src/orders/cancel.ts` as `orders/cancel.ts`, keeping the app when there are several. */
const shortPath = (path: string, several: boolean) =>
  path.replace(/^apps\/([^/]+)\/src\//, several ? "$1/" : "");

/**
 * Where the code of the project asks for a permission (mockup 2 of the permissions screens): an icon
 * button that opens everything that uses it, by kind, in the folding list of the add dialog of an
 * extension. A permission the tool found no use for shows a muted button that says so in a
 * sentence: the tool does not read every file, so it never says "unused".
 */
export function UsedBy({
  name,
  uses,
  apps,
  branch,
}: {
  name: string;
  uses: readonly Use[];
  apps: number;
  branch: string;
}) {
  const { t } = useTranslation("screens");
  const [open, setOpen] = useState(false);
  const groups: FoldGroup[] = KINDS.map(({ kind, icon, color }) => ({
    id: kind,
    label: t(`usedBy.kind.${kind}`),
    icon,
    color,
    items: uses
      .filter((use) => use.kind === kind)
      .map((use) => ({
        key: `${use.path}:${use.line ?? 0}`,
        // A route is its method and path, a workflow or an event its name; the file is said over the line.
        name: use.label ?? shortPath(use.path, apps > 1),
        code: true,
        ...(use.method === undefined ? {} : { method: use.method }),
        origin: `${shortPath(use.path, apps > 1)}${use.line === undefined ? "" : `:${use.line}`}`,
      })),
  }));
  return (
    <>
      <IconButton
        label={t(uses.length === 0 ? "usedBy.none" : "usedBy.open", { name })}
        className={uses.length === 0 ? "text-muted-foreground/50" : undefined}
        onClick={() => setOpen(true)}
      >
        <ListTree aria-hidden />
      </IconButton>
      <DialogShell open={open} onOpenChange={setOpen} className="max-w-lg p-5">
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <Dialog.Title className="text-base font-semibold">
              {t("usedBy.title")} <span className="font-mono">{name}</span>
            </Dialog.Title>
            <Dialog.Description className="text-sm text-muted-foreground">
              {t(uses.length === 0 ? "usedBy.nothing" : "usedBy.hint", { branch })}
            </Dialog.Description>
          </div>
          <FoldList groups={groups} />
          <DialogActions className="mt-2">
            <Button variant="outline" onClick={() => setOpen(false)}>
              {t("usedBy.close")}
            </Button>
          </DialogActions>
        </div>
      </DialogShell>
    </>
  );
}
